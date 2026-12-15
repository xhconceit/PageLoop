//! 回退只从已停用的资料库提取在用资料。维护任务负责绑定旧库身份并阻止并发切换。
//! 仅读既有目录和数据库，既不调用正常启动的迁移，也不打开可能需要恢复的日志。
use std::io::{ErrorKind, Read};
use std::path::Path;

use rusqlite::{Connection, OpenFlags, Transaction};

use super::{BackupReader, Directory, Error, database};
#[cfg(unix)]
use crate::storage::unix_files::same_file;
use crate::storage::{
    Disk, SCHEMA_VERSION, backup::Export, check_database, migration, new_uuid_v4,
};
#[cfg(windows)]
use crate::windows_files::same_file;

fn reject_sidecars(path: &Path) -> Result<(), Error> {
    for name in ["pageloop.db-journal", "pageloop.db-wal", "pageloop.db-shm"] {
        match path.join(name).symlink_metadata() {
            Err(error) if error.kind() == ErrorKind::NotFound => {}
            Err(error) => return Err(error.into()),
            Ok(_) => return Err(Error::Conflict),
        }
    }
    Ok(())
}

pub(in crate::storage) fn retained(
    path: &Path,
    generation: &str,
    revision: i64,
) -> Result<BackupReader, Error> {
    let backup_id = new_uuid_v4().map_err(|_| Error::Io)?;
    let export = read_only(path, |tx, disk| {
        Ok(Export::retained(
            tx, disk, generation, revision, &backup_id,
        )?)
    })?;
    Ok(export.into_reader()?)
}

pub(in crate::storage) fn read_only<T>(
    path: &Path,
    load: impl FnOnce(&Transaction<'_>, &Disk) -> Result<T, Error>,
) -> Result<T, Error> {
    let disk = Disk::existing(path).map_err(|_| Error::Invalid)?;
    let root = Directory::open_root(path)?;
    reject_sidecars(path)?;
    let mut database_file = root.open_file("pageloop.db")?;
    let metadata = database_file.metadata()?;
    // 即使以只读方式打开，WAL 模式也可能创建共享内存文件。只接受本应用使用的
    // 回滚日志格式，SQLite 文件头偏移 18、19 分别是写入、读取格式版本。
    let mut header = [0; 20];
    database_file
        .read_exact(&mut header)
        .map_err(|_| Error::Invalid)?;
    if header[18..] != [1, 1] {
        return Err(Error::Unsupported);
    }
    let mut conn = Connection::open_with_flags(
        disk.database(),
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NOFOLLOW,
    )?;
    database::configure(&conn)?;
    conn.execute_batch("PRAGMA query_only=ON;")?;
    let tx = conn.transaction()?;
    if migration::version(&tx).map_err(|_| Error::Invalid)? != SCHEMA_VERSION {
        return Err(Error::Unsupported);
    }
    database::check_read_only(&tx)?;
    check_database(&tx, &disk).map_err(|_| Error::Conflict)?;
    let value = load(&tx, &disk)?;
    check_database(&tx, &disk).map_err(|_| Error::Conflict)?;
    tx.commit()?;
    conn.close().map_err(|(_, error)| error)?;

    // 关闭 SQLite 后再开别的数据库文件描述符，避免误释放进程内的数据库锁。
    disk.validate().map_err(|_| Error::Conflict)?;
    reject_sidecars(path)?;
    let current = root.open_file("pageloop.db")?;
    let now = current.metadata()?;
    if !root.same(&Directory::open_root(path)?)?
        || !same_file(&database_file, &current)?
        || metadata.len() != now.len()
        || metadata.modified()? != now.modified()?
    {
        return Err(Error::Conflict);
    }
    Ok(value)
}
