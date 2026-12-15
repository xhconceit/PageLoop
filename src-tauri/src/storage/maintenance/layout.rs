//! 锁与控制库固定在原资料目录外。除了首次登记，缺少任何一项都不能补建。
use std::fs::{self, File, TryLockError};
use std::io::{self, ErrorKind};
use std::path::{Path, PathBuf};

use super::{Boundary, Error, valid_key};
use crate::storage::disk::Directory;
#[cfg(unix)]
use crate::storage::unix_files::{available_space, identity};
#[cfg(windows)]
use crate::windows_files::{available_space, identity};

const CONTROL: &str = "control.db";
const LIBRARIES: &str = "libraries";

pub(super) fn exists(path: &Path) -> io::Result<bool> {
    match path.symlink_metadata() {
        Ok(_) => Ok(true),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(false),
        Err(error) => Err(error),
    }
}

// Unix 上关闭额外打开的数据库句柄会释放本进程的 SQLite 记录锁。
pub(super) fn file_id(path: &Path) -> Result<String, Error> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        let meta = path.symlink_metadata()?;
        if !meta.is_file() || meta.nlink() != 1 {
            return Err(Error::RecoveryRequired);
        }
        Ok(format!("{}:{}", meta.dev(), meta.ino()))
    }
    #[cfg(windows)]
    {
        let parent = Directory::open_root(path.parent().ok_or(Error::Invalid)?)?;
        let name = path
            .file_name()
            .and_then(|s| s.to_str())
            .ok_or(Error::Invalid)?;
        Ok(identity(&parent.open_file(name)?)?)
    }
}

fn private(parent: &Directory, name: &str) -> Result<Directory, Error> {
    #[cfg(unix)]
    parent.create_child(name)?;
    #[cfg(windows)]
    parent.create_private_child(name)?;
    parent.sync()?;
    let dir = parent.child(name)?;
    if !dir.private()? {
        return Err(Error::Permission);
    }
    Ok(dir)
}

pub(super) struct Gate {
    pub(super) legacy: PathBuf,
    pub(super) libraries: PathBuf,
    pub(super) database: PathBuf,
    pub(super) anchor: String,
    parent: PathBuf,
    root: PathBuf,
    lock_name: String,
    lock: File,
}

impl Gate {
    pub(super) fn acquire(base: &Path, maintenance: bool) -> Result<(Self, bool), Error> {
        let parent = base.parent().ok_or(Error::Invalid)?;
        fs::create_dir_all(parent)?;
        let parent = parent.canonicalize()?;
        let dir = Directory::open_root(&parent)?;
        let name = base
            .file_name()
            .and_then(|s| s.to_str())
            .ok_or(Error::Invalid)?;
        let legacy = parent.join(name);
        if exists(&legacy)? {
            Directory::open_root(&legacy)?;
        }
        let folder = format!(".{name}.pageloop");
        let lock_name = format!("{folder}.lock");
        let root = parent.join(&folder);
        let fresh = !exists(&parent.join(&lock_name))?;
        if fresh && exists(&root)? {
            return Err(Error::RecoveryRequired);
        }
        let lock = if fresh {
            dir.create_file(&lock_name)?
        } else {
            dir.open_file(&lock_name)?
        };
        let result = if maintenance || fresh {
            lock.try_lock()
        } else {
            lock.try_lock_shared()
        };
        result.map_err(|e| match e {
            TryLockError::WouldBlock => Error::Busy,
            TryLockError::Error(e) => e.into(),
        })?;
        let mut gate = Self {
            legacy,
            libraries: root.join(LIBRARIES),
            database: root.join(CONTROL),
            parent,
            root,
            lock_name,
            lock,
            anchor: String::new(),
        };
        if fresh {
            gate.lock.sync_all()?;
            let control = private(&dir, &folder)?;
            private(&control, LIBRARIES)?;
            control.create_file(CONTROL)?.sync_all()?;
            control.sync()?;
        }
        gate.anchor = gate.identities().map_err(|_| Error::RecoveryRequired)?;
        Ok((gate, fresh))
    }

    fn identities(&self) -> Result<String, Error> {
        let parent = Directory::open_root(&self.parent)?;
        let root = Directory::open_root(&self.root)?;
        let libraries = root.child(LIBRARIES)?;
        let lock = identity(&self.lock)?;
        let volume = parent.identity()?;
        if lock != identity(&parent.open_file(&self.lock_name)?)?
            || !root.private()?
            || !libraries.private()?
            || root.identity()?.split(':').next() != volume.split(':').next()
            || libraries.identity()?.split(':').next() != volume.split(':').next()
        {
            return Err(Error::RecoveryRequired);
        }
        Ok([
            volume,
            lock,
            root.identity()?,
            libraries.identity()?,
            file_id(&self.database)?,
        ]
        .join("/"))
    }

    pub(super) fn validate(&self) -> Result<(), Error> {
        if self.anchor != self.identities()? {
            return Err(Error::RecoveryRequired);
        }
        Ok(())
    }

    pub(super) fn path(&self, key: Option<&str>) -> Result<PathBuf, Error> {
        match key {
            None => Ok(self.legacy.clone()),
            Some(id) if valid_key(id) => Ok(self.libraries.join(id)),
            _ => Err(Error::RecoveryRequired),
        }
    }

    pub(super) fn available(&self) -> Result<u64, Error> {
        Ok(available_space(&self.libraries)?.min(crate::storage::MAX_SAFE_INTEGER.unsigned_abs()))
    }
}

impl Boundary for Gate {
    fn external(&self, path: &Path) -> Result<(), Error> {
        self.validate()?;
        let mut ids = vec![Directory::open_root(&self.root)?.identity()?];
        if exists(&self.legacy)? {
            ids.push(Directory::open_root(&self.legacy)?.identity()?);
        }
        for ancestor in path.ancestors() {
            if ids.contains(&Directory::open_root(ancestor)?.identity()?) {
                return Err(Error::Permission);
            }
        }
        Ok(())
    }
}

// 主动释放，避免系统枚举文件时临时保留描述符，导致本进程下一次取得独占锁失败。
// Gate 只会在加锁成功后构造，实际连接和原件句柄在它之前销毁。
impl Drop for Gate {
    fn drop(&mut self) {
        if self.lock.unlock().is_err() {
            log::warn!("维护锁未能显式释放，等待文件句柄关闭");
        }
    }
}
