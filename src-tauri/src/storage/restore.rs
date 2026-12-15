//! 临时预检与整库切换共用隔离重建、重开和试读。只有阻塞任务持有文件，
//! 试读期间不持有 SQLite 连接。持久候选在最终位置封存，活动库由控制库选择。
mod database;
mod files;
mod retained;
#[cfg(test)]
mod tests;

use std::path::Path;
use std::time::Instant;

use serde::Serialize;
use serde_json::Value;

use super::{
    Library, Storage,
    backup::{BackupError, BackupReader, Summary, check_time},
    check_database,
    disk::Directory,
    generation, metadata, new_uuid_v4,
    publication::Error,
};
pub(super) use files::Seal;
use files::{Files, Purpose};
pub(super) use retained::{read_only, retained};

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Point {
    target_generation: String,
    target_revision: i64,
    target_next_material_id: i64,
}

impl Point {
    fn read(storage: &Storage) -> Result<Self, Error> {
        use rusqlite::{Connection, OpenFlags};
        // 仅读目标的提交点。正式连接只用于确认文件身份，不在其上运行预检查询。
        drop(storage.connection().map_err(|_| Error::Conflict)?);
        let mut conn = Connection::open_with_flags(
            storage.disk.database(),
            OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NOFOLLOW,
        )?;
        database::configure(&conn)?;
        let tx = conn.transaction()?;
        let meta = metadata(&tx).map_err(|_| Error::Invalid)?;
        let point = Self {
            target_generation: generation(&tx).map_err(|_| Error::Invalid)?,
            target_revision: meta.revision,
            target_next_material_id: meta.next_id,
        };
        check_database(&tx, &storage.disk).map_err(|_| Error::Conflict)?;
        tx.commit()?;
        conn.close().map_err(|(_, error)| error)?;
        drop(storage.connection().map_err(|_| Error::Conflict)?);
        Ok(point)
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Preview {
    #[serde(flatten)]
    source: Summary,
    source_next_material_id: i64,
    generation: String,
    revision: i64,
    next_material_id: i64,
    #[serde(flatten)]
    target: Option<Point>,
}

/// 尚未生效的独立资料库。按顺序提供重开后读出的资料及原件，只有临时预检会在释放时清理。
pub struct RestoreTrial {
    files: Files,
    library: Library,
    preview: Preview,
    delivery: Option<Delivery>,
}

struct Delivery {
    started: Instant,
    count: usize,
}

fn offline_error(error: Error) -> BackupError {
    match error {
        Error::Limit => BackupError::LimitExceeded,
        Error::Permission => BackupError::Permission,
        Error::NoSpace => BackupError::NoSpace,
        Error::Invalid | Error::Conflict => BackupError::Integrity,
        _ => BackupError::Io,
    }
}

impl RestoreTrial {
    /// 在系统临时目录按空环境规则独立建库，先同步原件再重开数据库对账。
    ///
    /// # Errors
    ///
    /// 空间、权限或重建失败，文件变化或重开检查不通过时停止，不访问活动库。
    pub fn offline(reader: &mut BackupReader) -> Result<Self, BackupError> {
        let parent = std::env::temp_dir();
        Self::build(&parent, Directory::open_root(&parent)?, reader, None).map_err(offline_error)
    }

    pub(super) fn desktop(
        parent: Directory,
        reader: &mut BackupReader,
        target: Option<&Storage>,
    ) -> Result<Self, Error> {
        Self::build(
            &std::env::temp_dir(),
            parent,
            reader,
            target.map(Point::read).transpose()?,
        )
    }

    pub(super) fn preview(&self, storage: &Storage) -> Result<Preview, Error> {
        if self.preview.target.as_ref() != Some(&Point::read(storage)?) {
            return Err(Error::Conflict);
        }
        Ok(self.preview.clone())
    }

    pub(super) fn sha256(&self) -> &str {
        &self.preview.source.sha256
    }

    fn build(
        parent: &Path,
        base: Directory,
        reader: &mut BackupReader,
        target: Option<Point>,
    ) -> Result<Self, Error> {
        let source_next_material_id = reader.candidate().next_material_id;
        let next_material_id = target.as_ref().map_or(source_next_material_id, |point| {
            point.target_next_material_id.max(source_next_material_id)
        });
        let generation = new_uuid_v4().map_err(|_| Error::Io)?;
        if target
            .as_ref()
            .is_some_and(|point| point.target_generation.eq_ignore_ascii_case(&generation))
        {
            return Err(Error::Conflict);
        }
        let (files, library) = Files::rebuild(
            parent,
            base,
            reader,
            &generation,
            next_material_id,
            Purpose::Temporary,
        )?;
        Ok(Self::trial(files, library, reader, target))
    }

    // 由维护任务在受控父目录下排他创建，关闭、失败和取消均保留现场。
    pub(super) fn persistent(
        parent: &Path,
        base: Directory,
        reader: &mut BackupReader,
        generation: &str,
        next_id: i64,
    ) -> Result<Self, Error> {
        let (files, library) = Files::rebuild(
            parent,
            base,
            reader,
            generation,
            next_id,
            Purpose::Persistent,
        )?;
        Ok(Self::trial(files, library, reader, None))
    }

    fn trial(files: Files, library: Library, reader: &BackupReader, target: Option<Point>) -> Self {
        let preview = Preview {
            source: reader.details(),
            source_next_material_id: reader.candidate().next_material_id,
            generation: library.generation.clone(),
            revision: library.revision,
            next_material_id: library.next_material_id,
            target,
        };
        Self {
            files,
            library,
            preview,
            delivery: None,
        }
    }

    /// 开始试读。只交付重开后的清单，重复读取不重置原件顺序和时限。
    ///
    /// # Errors
    ///
    /// 无法编码清单时停止试读。
    pub fn library(&mut self) -> Result<Value, BackupError> {
        let delivery = self.delivery.get_or_insert_with(|| Delivery {
            started: Instant::now(),
            count: 0,
        });
        check_time(delivery.started)?;
        serde_json::to_value(&self.library).map_err(|_| BackupError::InvalidLibrary)
    }

    // 兼容导出的来源快照协议，保留重读的所有资料，代号和版本仅标识导出时的来源。
    pub(super) fn export_library(&mut self, source: &Library) -> Result<Value, Error> {
        let mut data = self.library()?;
        data["generation"] = Value::String(source.generation.clone());
        data["revision"] = Value::from(source.revision);
        Ok(data)
    }

    pub(super) fn asset(&mut self, digest: &str) -> Result<Vec<u8>, Error> {
        let delivery = self.delivery.as_mut().ok_or(Error::Invalid)?;
        check_time(delivery.started)?;
        if self.library.referenced_digests().nth(delivery.count) != Some(digest) {
            return Err(Error::Invalid);
        }
        let bytes = self.files.read(digest, delivery.started)?;
        check_time(delivery.started)?;
        delivery.count += 1;
        Ok(bytes)
    }

    /// 只从本次重建的原件目录按资料顺序读取，一次一份。
    ///
    /// # Errors
    ///
    /// 顺序不符、身份变化、摘要异常或读取失败时拒绝交付。
    pub fn read_asset(&mut self, digest: &str) -> Result<Vec<u8>, BackupError> {
        self.asset(digest).map_err(offline_error)
    }

    pub(super) fn verify(&self) -> Result<(), Error> {
        if self.delivery.as_ref().map(|item| item.count)
            != Some(self.library.referenced_digests().count())
        {
            return Err(Error::Invalid);
        }
        self.verify_files()
    }

    pub(super) fn verify_files(&self) -> Result<(), Error> {
        self.files.verify(Instant::now())
    }

    pub(super) fn recheck_handles(&self) -> Result<(), Error> {
        self.files.recheck_handles()
    }

    pub(super) fn seal(&self) -> Result<Seal, Error> {
        self.verify()?;
        self.files.seal(&self.library.generation)
    }

    /// 仅在业务试读通过后复核封存内容。返回预检摘要，不切换库。
    ///
    /// # Errors
    ///
    /// 试读未完成、重建目录或任一文件发生变化时不能确认预检结果。
    pub fn finish(&self) -> Result<impl Serialize, BackupError> {
        self.verify().map_err(offline_error)?;
        Ok(&self.preview)
    }
}
