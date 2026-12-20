//! 一致快照封包与独立只读校验。读取器没有访问当前资料库或恢复的权限。
mod archive;
mod contract;
mod export;

pub(crate) use export::{Export, ExportError};

use std::collections::HashSet;
use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::time::{Duration, Instant};

pub(super) use super::source::MAX_OBJECT_BYTES;
use super::{Library, StoredMaterial, assets::hash, source};
use archive::Archive;
use contract::{MAX_MANIFEST_BYTES, Manifest};
use serde::Serialize;
use sha2::{Digest, Sha256};
use thiserror::Error;

pub(super) const MAX_ARCHIVE_BYTES: u64 = 1024 * 1024 * 1024;
pub(super) const MAX_ENTRIES: usize = 4099;

/// 备份读取失败的类别，消息不包含路径、资料名称或内容。
#[derive(Debug, Error, PartialEq, Eq)]
#[non_exhaustive]
pub enum BackupError {
    #[error("备份容器不合法或包含不支持的条目，请选择原始备份包。")]
    InvalidArchive,
    #[error("备份超过大小、数量或解析时间限制，请检查备份来源。")]
    LimitExceeded,
    #[error("备份数据校验失败，请使用另一份完整备份。")]
    Integrity,
    #[error("备份缺少必需条目，请使用完整备份。")]
    MissingEntry,
    #[error("无法读取备份或创建临时副本，请检查权限和可用空间。")]
    Io,
    #[error("备份暂存空间不足，请释放磁盘空间后重试。")]
    NoSpace,
    #[error("无法读写备份或暂存副本，请检查访问权限。")]
    Permission,
    #[error("备份版本不受支持，请使用匹配的 PageLoop 版本。")]
    UnsupportedVersion,
    #[error("备份清单无效，请检查备份来源。")]
    InvalidManifest,
    #[error("备份中的资料记录或引用无效，请选择其他备份。")]
    InvalidLibrary,
}

impl From<io::Error> for BackupError {
    fn from(error: io::Error) -> Self {
        match error.kind() {
            io::ErrorKind::TimedOut => Self::LimitExceeded,
            io::ErrorKind::UnexpectedEof => Self::InvalidArchive,
            io::ErrorKind::StorageFull | io::ErrorKind::QuotaExceeded => Self::NoSpace,
            io::ErrorKind::PermissionDenied => Self::Permission,
            _ => Self::Io,
        }
    }
}

#[cfg(test)]
mod tests;

const TIME_LIMIT: Duration = Duration::from_secs(120);

// 只保留匿名副本的句柄，解析和再次取件均不重新打开外部路径。
struct Snapshot {
    file: File,
    size: u64,
    start: Instant,
}

impl Snapshot {
    fn capture(
        mut source: impl Read,
        start: Instant,
        max_bytes: u64,
    ) -> Result<(Self, String), BackupError> {
        let mut file = tempfile::tempfile()?;
        let mut hasher = Sha256::new();
        let mut remaining = max_bytes;
        let mut block = [0; 64 * 1024];
        loop {
            check_time(start)?;
            let length = match source.read(&mut block) {
                Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
                result => result?,
            };
            if length == 0 {
                break;
            }
            let bytes = block.get(..length).ok_or(BackupError::Io)?;
            remaining = remaining
                .checked_sub(u64::try_from(length).map_err(|_| BackupError::LimitExceeded)?)
                .ok_or(BackupError::LimitExceeded)?;
            file.write_all(bytes)?;
            hasher.update(bytes);
        }
        let size = max_bytes
            .checked_sub(remaining)
            .ok_or(BackupError::LimitExceeded)?;
        Ok((
            Self { file, size, start },
            format!("{:x}", hasher.finalize()),
        ))
    }
}

pub(super) fn check_time(start: Instant) -> io::Result<()> {
    if start.elapsed() >= TIME_LIMIT {
        return Err(io::ErrorKind::TimedOut.into());
    }
    Ok(())
}

impl Read for Snapshot {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        check_time(self.start)?;
        self.file.read(buf)
    }
}

impl Seek for Snapshot {
    fn seek(&mut self, pos: SeekFrom) -> io::Result<u64> {
        self.file.seek(pos)
    }
}

fn read_entry(
    archive: &mut Archive<Snapshot>,
    name: &str,
    limit: u64,
) -> Result<Vec<u8>, BackupError> {
    let size = archive.size(name)?;
    if size > limit {
        return Err(BackupError::LimitExceeded);
    }
    let len = usize::try_from(size).map_err(|_| BackupError::LimitExceeded)?;
    let mut bytes = Vec::new();
    bytes
        .try_reserve_exact(len)
        .map_err(|_| BackupError::LimitExceeded)?;
    archive.copy(name, &mut bytes)?;
    Ok(bytes)
}

/// 已核对容器、清单、资料结构及原件的只读候选。还需逐本试读，不能直接切换资料库。
pub struct BackupReader {
    archive: Archive<Snapshot>,
    manifest: Manifest,
    library: Library,
    sha256: String,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(super) struct Summary {
    backup_id: String,
    created_at: String,
    pub(super) source_generation: String,
    source_revision: i64,
    pub(super) material_count: usize,
    object_count: usize,
    pub(super) total_bytes: u64,
    pub(super) sha256: String,
}

impl BackupReader {
    /// 在阻塞任务中读取已授权的备份字节，不打开应用资料库。副本随读取器释放。
    ///
    /// # Errors
    ///
    /// 遇到读写失败、超限、未知格式、校验失败或资料引用不完整时拒绝整包。
    pub fn open(source: impl Read) -> Result<Self, BackupError> {
        let start = Instant::now();
        let (snapshot, sha256) = Snapshot::capture(source, start, MAX_ARCHIVE_BYTES)?;
        let mut archive = Archive::open(snapshot)?;
        let digest = read_entry(&mut archive, "manifest.sha256", 64)?;
        let bytes = read_entry(&mut archive, "manifest.json", MAX_MANIFEST_BYTES)?;
        if digest != hash(&bytes).as_bytes() {
            return Err(BackupError::Integrity);
        }
        let manifest = Manifest::parse(&bytes)?;
        if archive.size("library.json")? != manifest.library.bytes {
            return Err(BackupError::Integrity);
        }
        let catalog = read_entry(&mut archive, "library.json", manifest.library.bytes)?;
        if hash(&catalog) != manifest.library.digest {
            return Err(BackupError::Integrity);
        }
        let library = manifest.catalog(&catalog)?;
        let quizzes: HashSet<_> = library
            .materials
            .iter()
            .filter_map(|item| item.quiz.as_ref().map(|quiz| quiz.digest.as_str()))
            .collect();
        // 名称已去重且受白名单约束。按清单逐一查找并核对总数，不能夹带孤立文件。
        for object in &manifest.objects {
            let name = format!("objects/{}", object.digest);
            if archive.size(&name)? != object.bytes {
                return Err(BackupError::Integrity);
            }
            if quizzes.contains(object.digest.as_str()) {
                let bytes = read_entry(&mut archive, &name, object.bytes)?;
                if hash(&bytes) != object.digest {
                    return Err(BackupError::Integrity);
                }
                source::check_quiz(&bytes).map_err(|error| match error {
                    source::SourceError::InvalidQuiz => BackupError::InvalidLibrary,
                    source::SourceError::Limit => BackupError::LimitExceeded,
                })?;
            } else {
                let mut hasher = Sha256::new();
                archive.copy(&name, &mut hasher)?;
                if format!("{:x}", hasher.finalize()) != object.digest {
                    return Err(BackupError::Integrity);
                }
            }
        }
        if archive.len() != manifest.object_count + 3 {
            return Err(BackupError::InvalidManifest);
        }
        check_time(start)?;
        Ok(Self {
            archive,
            manifest,
            library,
            sha256,
        })
    }

    /// 返回可供只读业务试读的资料清单。版本仅标识来源，不含保存凭据。
    pub fn library(&self) -> impl Serialize + '_ {
        #[derive(Serialize)]
        #[serde(rename_all = "camelCase")]
        struct Trial<'a> {
            version: i64,
            revision: i64,
            next_material_id: i64,
            materials: &'a [StoredMaterial],
        }
        Trial {
            version: self.library.version,
            revision: self.library.revision,
            next_material_id: self.library.next_material_id,
            materials: &self.library.materials,
        }
    }

    pub(crate) fn candidate(&self) -> &Library {
        &self.library
    }

    // 仅对已通过清单、内容与引用检查的唯一条目逐个回放，整次重建共用时限。
    pub(super) fn rebuild_objects(
        &mut self,
        start: Instant,
        mut create: impl FnMut(&str, u64) -> io::Result<File>,
    ) -> Result<(), BackupError> {
        self.archive.reader_mut().start = start;
        for entry in &self.manifest.objects {
            check_time(start)?;
            let mut file = create(&entry.digest, entry.bytes)?;
            self.archive
                .copy(&format!("objects/{}", entry.digest), &mut file)?;
            file.sync_all()?;
        }
        Ok(())
    }

    pub(crate) fn sha256(&self) -> &str {
        &self.sha256
    }

    // 只复制已试读的匿名副本，目标临时文件由发布方独占并在发布前重新核对。
    pub(crate) fn copy_archive(&mut self, output: &mut File) -> io::Result<u64> {
        if output.metadata()?.len() != 0 || output.stream_position()? != 0 {
            return Err(io::ErrorKind::AlreadyExists.into());
        }
        let snapshot = self.archive.reader_mut();
        let size = snapshot.size;
        if snapshot.file.metadata()?.len() != size {
            return Err(io::ErrorKind::InvalidData.into());
        }
        snapshot.start = Instant::now();
        snapshot.rewind()?;
        let copied = io::copy(&mut snapshot.take(size), output)?;
        if copied != size || snapshot.file.metadata()?.len() != size {
            return Err(io::ErrorKind::InvalidData.into());
        }
        check_time(snapshot.start)?;
        Ok(copied)
    }

    /// 返回业务试读的原件顺序。每本教材随后是可选的题库，共享原件按引用重复出现。
    pub fn referenced_digests(&self) -> impl Iterator<Item = &str> {
        self.library.referenced_digests()
    }

    /// 返回不含教材名称、学习记录或路径的核对信息。
    pub fn summary(&self) -> impl Serialize {
        self.details()
    }

    pub(super) fn details(&self) -> Summary {
        Summary {
            backup_id: self.manifest.backup_id.clone(),
            created_at: self.manifest.created_at.clone(),
            source_generation: self.manifest.source_generation.clone(),
            source_revision: self.manifest.source_revision,
            material_count: self.manifest.material_count,
            object_count: self.manifest.object_count,
            total_bytes: self.manifest.total_bytes,
            sha256: self.sha256.clone(),
        }
    }

    /// 按本包内已经核验的摘要读取单个原件。调用方应逐本试读并及时释放字节。
    ///
    /// # Errors
    ///
    /// 摘要未登记、读取超时、临时存储不可读或内容改变时返回错误。
    pub fn read_asset(&mut self, digest: &str) -> Result<Vec<u8>, BackupError> {
        let entry = self
            .manifest
            .object(digest)
            .ok_or(BackupError::MissingEntry)?;
        // 结构预检已完成。每次按需读件单独限时，整次业务试读另由调用方限时。
        self.archive.reader_mut().start = Instant::now();
        let bytes = read_entry(&mut self.archive, &format!("objects/{digest}"), entry.bytes)?;
        if hash(&bytes) != digest {
            return Err(BackupError::Integrity);
        }
        Ok(bytes)
    }
}
