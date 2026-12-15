//! 活动库写事务或已保留库的只读事务只负责固定数据和原件，成品封包、试读、发布均不再访问来源。
use std::collections::BTreeMap;
use std::fs::File;
use std::io::{self, Read, Seek, Write};
use std::time::Instant;

use rusqlite::{Connection, Transaction, TransactionBehavior};
use sha2::{Digest, Sha256};
use time::{OffsetDateTime, format_description::well_known::Rfc3339};

use super::contract::{
    Catalog, Entry, MAX_LIBRARY_BYTES, MAX_MANIFEST_BYTES, MAX_MATERIALS, Manifest,
};
use super::{BackupError, BackupReader, MAX_ARCHIVE_BYTES, MAX_OBJECT_BYTES, check_time, hash};
use crate::storage::{Disk, Library, SCHEMA_VERSION, Storage, check_database, disk::AssetStamp};
use ExportError::{Busy, Conflict, Invalid, Io, Limit, NoSpace, Permission};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum ExportError {
    Busy,
    Conflict,
    Limit,
    NoSpace,
    Permission,
    Invalid,
    Io,
}

impl From<io::Error> for ExportError {
    fn from(error: io::Error) -> Self {
        match error.kind() {
            io::ErrorKind::StorageFull | io::ErrorKind::QuotaExceeded => NoSpace,
            io::ErrorKind::PermissionDenied | io::ErrorKind::ReadOnlyFilesystem => Permission,
            io::ErrorKind::InvalidData | io::ErrorKind::UnexpectedEof => Invalid,
            io::ErrorKind::TimedOut => Limit,
            _ => Io,
        }
    }
}

impl From<rusqlite::Error> for ExportError {
    fn from(error: rusqlite::Error) -> Self {
        use rusqlite::ErrorCode;
        match error.sqlite_error_code() {
            Some(ErrorCode::DatabaseBusy | ErrorCode::DatabaseLocked) => Busy,
            Some(ErrorCode::DiskFull) => NoSpace,
            Some(ErrorCode::ReadOnly | ErrorCode::PermissionDenied) => Permission,
            _ => Io,
        }
    }
}

impl From<BackupError> for ExportError {
    fn from(error: BackupError) -> Self {
        match error {
            BackupError::LimitExceeded => Limit,
            BackupError::NoSpace => NoSpace,
            BackupError::Permission => Permission,
            BackupError::Io => Io,
            _ => Invalid,
        }
    }
}

#[cfg(unix)]
fn available(file: &File) -> io::Result<u64> {
    let stats = rustix::fs::fstatvfs(file)?;
    Ok(stats.f_bavail.saturating_mul(stats.f_frsize))
}

#[cfg(windows)]
fn available(_: &File) -> io::Result<u64> {
    crate::windows_files::available_space(&std::env::temp_dir())
}

// 先在 SQL 层限制加载量。原始字段之和只作下界，序列化后仍须检查精确字节数。
fn check_database_budget(tx: &Connection) -> Result<(), ExportError> {
    let (count, bytes): (usize, u64) = tx
        .query_row(
            "SELECT COUNT(*), COALESCE(SUM(length(CAST(material_name AS BLOB))
         + length(CAST(book_name AS BLOB)) + COALESCE(length(CAST(quiz_name AS BLOB)),0)
         + length(CAST(progress AS BLOB))),0) FROM library_entries",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .map_err(|_| Invalid)?;
    if count > MAX_MATERIALS || bytes > MAX_LIBRARY_BYTES {
        return Err(Limit);
    }
    Ok(())
}

impl Storage {
    pub(crate) fn capture(
        &self,
        generation: &str,
        revision: i64,
        backup_id: &str,
    ) -> Result<Export, ExportError> {
        Export::stage(|space, staged| {
            self.capture_into(generation, revision, backup_id, space, staged)
        })
    }

    fn capture_into(
        &self,
        generation: &str,
        revision: i64,
        backup_id: &str,
        space: u64,
        out: &mut impl Write,
    ) -> Result<Captured, ExportError> {
        let mut conn = self.connection().map_err(|_| Invalid)?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        check_database(&tx, &self.disk).map_err(|_| Invalid)?;
        let source =
            Captured::snapshot(&tx, &self.disk, generation, revision, backup_id, space, out)?;
        check_database(&tx, &self.disk).map_err(|_| Invalid)?;
        tx.commit()?;
        Ok(source)
    }
}

// 所有条目的原字节连续保存在单个匿名文件中。避免为每个原件一直持有文件句柄。
pub(crate) struct Export {
    source: Captured,
    staged: File,
}

struct Captured {
    manifest: Manifest,
    catalog: Catalog,
    members: Vec<Member>,
    size: u64,
}

fn measure(disk: &Disk, library: &Library) -> Result<BTreeMap<String, AssetStamp>, ExportError> {
    let mut objects = BTreeMap::new();
    for record in &library.materials {
        for file in std::iter::once(&record.book).chain(&record.quiz) {
            if objects.contains_key(&file.digest) {
                continue;
            }
            let stamp = disk.asset(&file.digest).map_err(|_| Invalid)?.stamp()?;
            if stamp.bytes == 0 {
                return Err(Invalid);
            }
            if stamp.bytes > MAX_OBJECT_BYTES {
                return Err(Limit);
            }
            objects.insert(file.digest.clone(), stamp);
        }
    }
    Ok(objects)
}

fn length(bytes: &[u8]) -> Result<u64, ExportError> {
    u64::try_from(bytes.len()).map_err(|_| Limit)
}

impl Captured {
    fn snapshot(
        tx: &Transaction<'_>,
        disk: &Disk,
        generation: &str,
        revision: i64,
        backup_id: &str,
        space: u64,
        out: &mut impl Write,
    ) -> Result<Self, ExportError> {
        check_database_budget(tx)?;
        // 共用启动读取逻辑，检查库代号、版本、最近回执、顺序、登记表和外键。
        let library = Storage::read_library(tx).map_err(|_| Invalid)?;
        if library.generation != generation || library.revision != revision {
            return Err(Conflict);
        }
        Self::capture(library, backup_id, disk, space, out)
    }

    fn capture(
        library: Library,
        backup_id: &str,
        disk: &Disk,
        space: u64,
        out: &mut impl Write,
    ) -> Result<Self, ExportError> {
        let start = Instant::now();
        let created_at = OffsetDateTime::now_utc()
            .format(&Rfc3339)
            .map_err(|_| Invalid)?;
        let measured = measure(disk, &library)?;
        let objects: Vec<_> = measured
            .iter()
            .map(|(digest, stamp)| Entry {
                digest: digest.clone(),
                bytes: stamp.bytes,
            })
            .collect();
        let catalog = Catalog {
            version: library.version,
            next_material_id: library.next_material_id,
            materials: library.materials,
        };
        let data = serde_json::to_vec(&catalog).map_err(|_| Invalid)?;
        let bytes = length(&data)?;
        let total_bytes = objects
            .iter()
            .try_fold(bytes, |n, object| n.checked_add(object.bytes).ok_or(Limit))?;
        let manifest = Manifest {
            format: "pageloop-backup".into(),
            format_version: 1,
            schema_version: SCHEMA_VERSION,
            backup_id: backup_id.to_owned(),
            source_generation: library.generation,
            source_revision: library.revision,
            app_version: env!("CARGO_PKG_VERSION").into(),
            created_at,
            material_count: catalog.materials.len(),
            object_count: objects.len(),
            total_bytes,
            library: Entry {
                digest: hash(&data),
                bytes,
            },
            objects,
        };
        let meta = serde_json::to_vec(&manifest).map_err(|_| Invalid)?;
        if length(&meta)? > MAX_MANIFEST_BYTES {
            return Err(Limit);
        }
        // 复用读取契约，特别是引用次数预算、深度限制和元数据版本。
        Manifest::parse(&meta)?.catalog(&data)?;
        let needed = total_bytes
            .checked_add(length(&meta)?)
            .and_then(|n| n.checked_add(64))
            .ok_or(Limit)?;
        if needed > space {
            return Err(NoSpace);
        }

        let checksum = hash(&meta);
        let records = [
            ("manifest.json", meta.as_slice()),
            ("manifest.sha256", checksum.as_bytes()),
            ("library.json", data.as_slice()),
        ];
        let mut members = Vec::with_capacity(manifest.object_count + records.len());
        for (name, contents) in records {
            members.push(Member::new(
                name.into(),
                length(contents)?,
                crc32fast::hash(contents),
            )?);
        }
        for (digest, stamp) in &measured {
            members.push(Member::new(format!("objects/{digest}"), stamp.bytes, 0)?);
        }
        // 包括 ZIP 头、文件名和中央目录，在写入暂存之前就必须满足整包上限。
        let size = archive_size(&members)?;

        for (_, contents) in records {
            out.write_all(contents)?;
        }
        for (member, (digest, stamp)) in members.iter_mut().skip(records.len()).zip(&measured) {
            let mut sink = Staging {
                out,
                crc: crc32fast::Hasher::new(),
                start,
            };
            disk.copy_asset(digest, stamp, &mut sink)?;
            member.crc = sink.crc.finalize();
        }
        check_time(start)?;
        Ok(Self {
            manifest,
            catalog,
            members,
            size,
        })
    }
}

fn archive_size(members: &[Member]) -> Result<u64, ExportError> {
    let size = members.iter().try_fold(22_u64, |sum, member| {
        sum.checked_add(member.encoded_size()).ok_or(Limit)
    })?;
    if size > MAX_ARCHIVE_BYTES {
        return Err(Limit);
    }
    Ok(size)
}

struct Staging<'a, W> {
    out: &'a mut W,
    crc: crc32fast::Hasher,
    start: Instant,
}

impl<W: Write> Write for Staging<'_, W> {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        check_time(self.start)?;
        self.out.write_all(buf)?;
        self.crc.update(buf);
        Ok(buf.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        self.out.flush()
    }
}

impl Export {
    fn stage(
        capture: impl FnOnce(u64, &mut File) -> Result<Captured, ExportError>,
    ) -> Result<Self, ExportError> {
        let mut staged = tempfile::tempfile()?;
        let source = capture(available(&staged)?, &mut staged)?;
        Ok(Self { source, staged })
    }

    pub(in crate::storage) fn retained(
        tx: &Transaction<'_>,
        disk: &Disk,
        generation: &str,
        revision: i64,
        backup_id: &str,
    ) -> Result<Self, ExportError> {
        Self::stage(|space, staged| {
            Captured::snapshot(tx, disk, generation, revision, backup_id, space, staged)
        })
    }

    pub(in crate::storage) fn into_reader(mut self) -> Result<BackupReader, ExportError> {
        let mut archive = tempfile::tempfile()?;
        if available(&archive)? < self.size().checked_mul(2).ok_or(Limit)? {
            return Err(NoSpace);
        }
        let digest = self.write(&mut archive)?;
        archive.rewind()?;
        let reader = BackupReader::open(archive)?;
        if digest != reader.sha256() {
            return Err(Invalid);
        }
        self.verify(&reader)?;
        Ok(reader)
    }

    pub(crate) fn size(&self) -> u64 {
        self.source.size
    }

    // 比对锁内捕获的数据。读取器已逐个验证实际原件与清单声明的摘要和长度。
    pub(crate) fn verify(&self, reader: &BackupReader) -> Result<(), ExportError> {
        let source = &self.source;
        let candidate = reader.candidate();
        if source.manifest != reader.manifest
            || source.manifest.source_generation != candidate.generation
            || source.manifest.source_revision != candidate.revision
            || source.catalog.version != candidate.version
            || source.catalog.next_material_id != candidate.next_material_id
            || source.catalog.materials != candidate.materials
        {
            return Err(Invalid);
        }
        Ok(())
    }

    // 仅接受新建的空文件。整包摘要从写入流独立计算，发布方须从原句柄重读核对。
    pub(crate) fn write(&mut self, out: &mut File) -> Result<String, ExportError> {
        if out.metadata()?.len() != 0 || out.stream_position()? != 0 {
            return Err(Invalid);
        }
        self.staged.rewind()?;
        let mut zip = ZipWriter {
            out,
            hash: Sha256::new(),
            position: 0,
        };
        let mut central = Vec::new();
        let start = Instant::now();
        let mut buffer = [0; 64 * 1024];
        for member in &self.source.members {
            member.headers(&mut zip, &mut central)?;
            let mut payload = (&mut self.staged).take(u64::from(member.size));
            while payload.limit() > 0 {
                check_time(start)?;
                let count = payload.read(&mut buffer)?;
                if count == 0 {
                    return Err(Invalid);
                }
                zip.append(&buffer[..count])?;
            }
        }
        let count = u16::try_from(self.source.members.len()).map_err(|_| Limit)?;
        let offset = zip.position;
        let size = u32::try_from(central.len()).map_err(|_| Limit)?;
        zip.append(&central)?;
        zip.append(b"PK\x05\x06\0\0\0\0")?;
        zip.append(&count.to_le_bytes())?;
        zip.append(&count.to_le_bytes())?;
        zip.append(&size.to_le_bytes())?;
        zip.append(&offset.to_le_bytes())?;
        zip.append(&[0, 0])?;
        if u64::from(zip.position) != self.size() {
            return Err(Invalid);
        }
        Ok(format!("{:x}", zip.hash.finalize()))
    }
}

struct ZipWriter<'a> {
    out: &'a mut File,
    hash: Sha256,
    position: u32,
}

impl ZipWriter<'_> {
    fn append(&mut self, bytes: &[u8]) -> Result<(), ExportError> {
        let size = u32::try_from(bytes.len()).map_err(|_| Limit)?;
        self.position = self.position.checked_add(size).ok_or(Limit)?;
        self.out.write_all(bytes)?;
        self.hash.update(bytes);
        Ok(())
    }
}

struct Member {
    name: String,
    name_len: u16,
    size: u32,
    crc: u32,
}

impl Member {
    fn new(name: String, bytes: u64, crc: u32) -> Result<Self, ExportError> {
        let name_len = u16::try_from(name.len()).map_err(|_| Limit)?;
        let size = u32::try_from(bytes).map_err(|_| Limit)?;
        Ok(Self {
            name,
            name_len,
            size,
            crc,
        })
    }

    fn encoded_size(&self) -> u64 {
        30 + 46 + 2 * u64::from(self.name_len) + u64::from(self.size)
    }

    fn headers(&self, zip: &mut ZipWriter<'_>, central: &mut Vec<u8>) -> Result<(), ExportError> {
        // ZIP32 STORE，无扩展、注释和数据描述符。固定 DOS 日期 1980-01-01，
        // 取得快照的真实时间由 manifest.json 中的 UTC 时间唯一表达。
        let mut common = [0_u8; 26];
        common[0] = 20;
        common[8] = 33;
        common[10..14].copy_from_slice(&self.crc.to_le_bytes());
        common[14..18].copy_from_slice(&self.size.to_le_bytes());
        common[18..22].copy_from_slice(&self.size.to_le_bytes());
        common[22..24].copy_from_slice(&self.name_len.to_le_bytes());
        let offset = zip.position;
        zip.append(b"PK\x03\x04")?;
        zip.append(&common)?;
        zip.append(self.name.as_bytes())?;
        central.extend_from_slice(b"PK\x01\x02\x14\x03");
        central.extend_from_slice(&common);
        central.extend_from_slice(&[0; 6]);
        central.extend_from_slice(&0x8180_0000_u32.to_le_bytes());
        central.extend_from_slice(&offset.to_le_bytes());
        central.extend_from_slice(self.name.as_bytes());
        Ok(())
    }
}

#[cfg(test)]
#[path = "export_tests.rs"]
mod tests;
