//! 只使用宿主选定的目录。临时成品与最终文件在同一卷，任何路径都不作为删除凭据。
use std::fs::File;
use std::io::{self, Read};
use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};

use super::{Error, Receipt, Storage, new_id};
#[cfg(unix)]
use crate::storage::unix_files::{Directory, available_space, identity, same_file};
#[cfg(windows)]
use crate::windows_files::{Directory, available_space, identity, same_file};

pub(super) struct Target {
    selected: PathBuf,
    path: PathBuf,
    dir: Directory,
    pub(super) id: String,
}

pub(super) fn capacity(path: &Path, bytes: u64) -> Result<(), Error> {
    if available_space(path)? < bytes {
        return Err(Error::NoSpace);
    }
    Ok(())
}

pub(super) struct Pending {
    name: String,
    pub(super) file: File,
    pub(super) id: String,
}

// 从最后一次整包摘要校验到回执提交期间保留句柄，避免等待写锁时文件被调换。
pub(super) struct Verified {
    file: File,
    bytes: u64,
    modified: std::time::SystemTime,
    pub(super) id: String,
}

pub(in crate::storage) trait Boundary {
    fn external(&self, path: &Path) -> Result<(), Error>;
}

impl Boundary for Storage {
    fn external(&self, path: &Path) -> Result<(), Error> {
        self.disk.validate().map_err(|_| Error::Conflict)?;
        if let Some(lease) = &self.managed {
            lease.external(path)?;
        }
        let db = self.disk.database();
        let root = db.parent().ok_or(Error::Permission)?;
        if path.starts_with(root) {
            return Err(Error::Permission);
        }
        // 核对真实目录身份，大小写别名、符号链接和挂载别名不能绕过保护。
        let library = Directory::open_root(root)?;
        let mut protected = vec![library.identity()?];
        for name in ["objects", "recovery", "files"] {
            match library.child(name) {
                Ok(dir) => protected.push(dir.identity()?),
                Err(e) if e.kind() == io::ErrorKind::NotFound => {}
                Err(e) => return Err(e.into()),
            }
        }
        for ancestor in path.ancestors() {
            let id = Directory::open_root(ancestor)?.identity()?;
            if protected.contains(&id) {
                return Err(Error::Permission);
            }
        }
        Ok(())
    }
}

impl Target {
    pub(super) fn scratch(storage: &Storage) -> Result<Directory, Error> {
        Ok(Self::open(storage, &std::env::temp_dir())?.dir)
    }

    pub(super) fn open(storage: &impl Boundary, path: &Path) -> Result<Self, Error> {
        let dir = Directory::open_root(path)?;
        let id = dir.identity()?;
        let target = Self {
            selected: path.to_owned(),
            path: path.canonicalize()?,
            dir,
            id,
        };
        target.validate(storage)?;
        Ok(target)
    }

    pub(super) fn validate(&self, storage: &impl Boundary) -> Result<(), Error> {
        // 规范化后旧目录可能仍然可用，但用户选择路径中的上级别名已经改指另一处。
        if self.selected != self.path
            && !self
                .dir
                .same(&Directory::open_root(&self.selected).map_err(|_| Error::Conflict)?)?
        {
            return Err(Error::Conflict);
        }
        if !self.dir.same(&Directory::open_root(&self.path)?)? {
            return Err(Error::Conflict);
        }
        storage.external(&self.path)
    }

    pub(super) fn open_file(&self, name: &str) -> io::Result<File> {
        self.dir.open_file(name)
    }

    pub(super) fn check(&self, storage: &Storage, name: &str, size: u64) -> Result<(), Error> {
        self.validate(storage)?;
        match self.path.join(name).symlink_metadata() {
            Ok(_) => return Err(Error::Exists),
            Err(e) if e.kind() == io::ErrorKind::NotFound => {}
            Err(e) => return Err(e.into()),
        }
        capacity(&self.path, size)
    }

    pub(super) fn create(
        &self,
        storage: &Storage,
        name: &str,
        size: u64,
    ) -> Result<Pending, Error> {
        self.check(storage, name, size)?;
        let name = format!(".pageloop-{}.part", new_id()?);
        let file = self.dir.create_file(&name)?;
        let id = identity(&file)?;
        Ok(Pending { name, file, id })
    }

    pub(super) fn verify_temp(
        &self,
        storage: &Storage,
        temp: &Pending,
        receipt: &Receipt,
    ) -> Result<(), Error> {
        self.validate(storage)?;
        self.verify(&temp.name, &temp.id, &receipt.sha256, Some(&temp.file))
            .map(drop)
    }

    pub(super) fn move_file(
        &self,
        storage: &Storage,
        temp: &Pending,
        receipt: &Receipt,
    ) -> Result<(), Error> {
        self.validate(storage)?;
        if !same_file(&temp.file, &self.dir.open_file(&temp.name)?)? {
            return Err(Error::Invalid);
        }
        self.dir
            .move_exclusive(&temp.name, &self.dir, &receipt.file_name)?;
        Ok(())
    }

    pub(super) fn confirm(
        &self,
        storage: &Storage,
        id: &str,
        receipt: &Receipt,
        file: Option<&File>,
    ) -> Result<Verified, Error> {
        self.validate(storage)?;
        self.dir.sync()?;
        let verified = self.verify(&receipt.file_name, id, &receipt.sha256, file)?;
        self.recheck(storage, receipt, &verified)?;
        Ok(verified)
    }

    pub(super) fn recheck(
        &self,
        storage: &Storage,
        receipt: &Receipt,
        verified: &Verified,
    ) -> Result<(), Error> {
        self.validate(storage)?;
        let current = self.dir.open_file(&receipt.file_name)?;
        let metadata = current.metadata()?;
        if !same_file(&current, &verified.file)?
            || metadata.len() != verified.bytes
            || metadata.modified()? != verified.modified
        {
            return Err(Error::Invalid);
        }
        Ok(())
    }

    fn verify(
        &self,
        name: &str,
        id: &str,
        digest: &str,
        pinned: Option<&File>,
    ) -> Result<Verified, Error> {
        let file = self.dir.open_file(name)?;
        if identity(&file)? != id {
            return Err(Error::Invalid);
        }
        if let Some(pinned) = pinned
            && !same_file(pinned, &file)?
        {
            return Err(Error::Invalid);
        }
        let before = file.metadata()?;
        let modified = before.modified()?;
        let mut hash = Sha256::new();
        let size = io::copy(&mut (&file).take(1024 * 1024 * 1024 + 1), &mut hash)?;
        if size > 1024 * 1024 * 1024
            || before.len() != size
            || file.metadata()?.modified()? != modified
            || format!("{:x}", hash.finalize()) != digest
            || !same_file(&file, &self.dir.open_file(name)?)?
        {
            return Err(Error::Invalid);
        }
        Ok(Verified {
            file,
            bytes: size,
            modified,
            id: id.to_owned(),
        })
    }
}
