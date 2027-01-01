//! 原件只靠目录句柄和文件句柄定位。数据库中的摘要不能单独证明文件归属。
use std::fs::File;
use std::io::{self, ErrorKind, Read, Seek, Write};
use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};

use super::assets::{hash, valid_digest};
#[cfg(unix)]
pub(super) use super::unix_files::Directory;
#[cfg(unix)]
use super::unix_files::same_file;
#[cfg(windows)]
pub(super) use crate::windows_files::Directory;
#[cfg(windows)]
use crate::windows_files::same_file;

#[cfg(test)]
#[path = "disk_tests.rs"]
mod tests;

const DIRECTORY_CHANGED: &str = "资料目录已变化，请检查目录后重新打开应用。";
const INVALID_FILE: &str = "本地原件丢失、被替换或不是独立的普通文件，请恢复原件后重试。";
const CORRUPT: &str = "本地原件校验失败，请恢复原件后重试。";

pub(super) struct Disk {
    path: PathBuf,
    root: Directory,
    objects: Directory,
}

pub(super) struct Asset {
    pub(super) digest: String,
    file: File,
}

impl Asset {
    pub(super) fn read_limited(&mut self, limit: u64) -> Result<Vec<u8>, String> {
        let size = self.file.metadata().map_err(|_| INVALID_FILE)?.len();
        if size > limit {
            return Err("原件大小超过限制，请拆分后重新导入。".into());
        }
        // 同一只读句柄上限量读取，多读一个字节以识别读取期间的文件增长。
        self.file.rewind().map_err(|_| INVALID_FILE)?;
        let data = read_bytes((&self.file).take(size.saturating_add(1)))?;
        if u64::try_from(data.len()).map_err(|_| CORRUPT)? != size || hash(&data) != self.digest {
            return Err(CORRUPT.into());
        }
        Ok(data)
    }
}

pub(super) enum Added {
    Published(Asset),
    Existing(Asset),
}

struct Pending {
    name: String,
    file: File,
}

fn read_bytes(mut file: impl Read) -> Result<Vec<u8>, String> {
    let mut data = Vec::new();
    file.read_to_end(&mut data)
        .map_err(|_| "无法读取本地原件，请检查读取权限。")?;
    Ok(data)
}

fn verify(mut file: File, digest: &str) -> Result<(), String> {
    let mut hasher = Sha256::new();
    io::copy(&mut file, &mut hasher).map_err(|_| "无法读取本地原件，请检查读取权限。")?;
    if format!("{:x}", hasher.finalize()) != digest {
        return Err(CORRUPT.into());
    }
    Ok(())
}

// 保持 expected 打开，避免旧文件删除后文件编号被复用。核验和读取都使用本次打开的同一个句柄。
fn matching(dir: &Directory, name: &str, expected: &File) -> Result<File, String> {
    let file = dir.open_file(name).map_err(|_| INVALID_FILE)?;
    if !same_file(expected, &file).map_err(|_| INVALID_FILE)? {
        return Err(INVALID_FILE.into());
    }
    Ok(file)
}

impl Disk {
    pub(super) fn open(base: &Path) -> Result<Self, String> {
        let root = Directory::open_root(base).map_err(|_| DIRECTORY_CHANGED)?;
        let path = base.canonicalize().map_err(|_| DIRECTORY_CHANGED)?;
        if root.has_entries().map_err(|_| DIRECTORY_CHANGED)? {
            return Err("资料目录已有文件，已停止初始化。请检查本地资料库。".into());
        }
        let objects = root
            .create_child("objects")
            .and_then(|()| root.sync())
            .and_then(|()| root.child("objects"))
            .map_err(|_| "无法创建原件目录，请检查目录及写入权限。")?;
        let disk = Self {
            path,
            root,
            objects,
        };
        disk.validate()?;
        Ok(disk)
    }

    // 重开时不能补建缺失的目录。
    pub(super) fn existing(base: &Path) -> Result<Self, String> {
        let root = Directory::open_root(base).map_err(|_| DIRECTORY_CHANGED)?;
        let disk = Self {
            path: base.canonicalize().map_err(|_| DIRECTORY_CHANGED)?,
            objects: root.child("objects").map_err(|_| DIRECTORY_CHANGED)?,
            root,
        };
        disk.validate()?;
        Ok(disk)
    }

    pub(super) fn database(&self) -> PathBuf {
        self.path.join("pageloop.db")
    }

    pub(super) fn check_database_file(&self) -> Result<(), String> {
        self.validate()?;
        // Unix 下绝不自行打开再关闭 SQLite 文件，以免释放进程持有的数据库锁。
        #[cfg(unix)]
        {
            use std::os::unix::fs::MetadataExt;
            let meta = self
                .database()
                .symlink_metadata()
                .map_err(|_| "无法检查本地资料库，请检查数据库路径及目录权限。")?;
            if !meta.is_file() || meta.nlink() != 1 {
                return Err("数据库必须是没有额外硬链接的普通文件，请检查资料目录。".into());
            }
        }
        #[cfg(windows)]
        self.root
            .open_file("pageloop.db")
            .map_err(|_| "请检查数据库文件的链接及权限。")?;
        Ok(())
    }

    pub(super) fn validate(&self) -> Result<(), String> {
        let current = || -> io::Result<bool> {
            Ok(self.root.same(&Directory::open_root(&self.path)?)?
                && self.objects.same(&self.root.child("objects")?)?)
        };
        if !current().map_err(|_| DIRECTORY_CHANGED)? {
            return Err(DIRECTORY_CHANGED.into());
        }
        Ok(())
    }

    pub(super) fn create_database(&self) -> Result<(), String> {
        self.validate()?;
        self.root
            .create_file("pageloop.db")
            .and_then(|file| file.sync_all())
            .and_then(|()| self.root.sync())
            .map_err(|_| "无法新建资料库，请检查文件是否已存在及目录权限。".to_owned())
    }

    pub(super) fn asset(&self, digest: &str) -> Result<Asset, String> {
        if !valid_digest(digest) {
            return Err("资料摘要无效，请检查本地资料库。".into());
        }
        self.validate()?;
        let file = self.objects.open_file(digest).map_err(|_| INVALID_FILE)?;
        Ok(Asset {
            digest: digest.into(),
            file,
        })
    }

    pub(super) fn read(&self, digest: &str) -> Result<Vec<u8>, String> {
        self.asset(digest)?.read_limited(u64::MAX)
    }

    pub(super) fn verify(&self, asset: &Asset) -> Result<(), String> {
        self.validate()?;
        verify(
            matching(&self.objects, &asset.digest, &asset.file)?,
            &asset.digest,
        )?;
        matching(&self.objects, &asset.digest, &asset.file)?;
        Ok(())
    }

    // 保留失败的临时项供检查。按名字自动清理可能删掉刚被换进来的文件。
    fn stage(&self, data: &[u8]) -> Result<Pending, String> {
        let name = format!(".pending-{}", super::new_uuid_v4()?);
        let mut file = self
            .objects
            .create_file(&name)
            .map_err(|_| "无法创建临时文件，请检查目录权限。")?;
        file.write_all(data)
            .and_then(|()| file.sync_all())
            .map_err(|_| "无法写入原件，请检查可用空间和目录权限。")?;
        Ok(Pending { name, file })
    }

    fn publish(&self, pending: Pending, digest: &str) -> Result<Asset, String> {
        self.validate()?;
        verify(
            matching(&self.objects, &pending.name, &pending.file)?,
            digest,
        )?;
        self.objects
            .rename_exclusive(&pending.name, digest)
            .map_err(|_| "无法发布原件，请检查文件是否已存在及目录权限。")?;
        // 排他移动保证不覆盖目标，但不能保证移走的是预期的源文件。
        let result = matching(&self.objects, digest, &pending.file).and_then(|_| {
            self.objects
                .sync()
                .map_err(|_| "无法同步原件目录，请检查磁盘状态。".into())
        });
        if let Err(error) = result {
            if self
                .objects
                .rename_exclusive(digest, &pending.name)
                .is_err()
            {
                log::warn!("发布失败后无法安全退回，请检查原件目录");
            }
            return Err(error);
        }
        Ok(Asset {
            digest: digest.into(),
            file: pending.file,
        })
    }

    pub(super) fn add(&self, digest: &str, data: &[u8]) -> Result<Added, String> {
        if data.is_empty() || hash(data) != digest {
            return Err("原件为空或摘要不一致，请重新导入。".into());
        }
        self.validate()?;
        match self.objects.open_file(digest) {
            Ok(file) => Ok(Added::Existing(Asset {
                digest: digest.into(),
                file,
            })),
            Err(error) if error.kind() == ErrorKind::NotFound => self
                .publish(self.stage(data)?, digest)
                .map(Added::Published),
            Err(_) => Err(INVALID_FILE.into()),
        }
    }

    pub(super) fn delete(&self, asset: &Asset) -> Result<(), String> {
        self.verify(asset)?;
        // 原摘要名可能马上被复用。排他改为一次性文件名后，只删除核对过的这一份。
        let name = format!(".delete-{}", super::new_uuid_v4()?);
        self.objects
            .rename_exclusive(&asset.digest, &name)
            .map_err(|_| "无法分离待删除副本")?;
        self.finish_delete(asset, &name)
    }

    fn finish_delete(&self, asset: &Asset, name: &str) -> Result<(), String> {
        let result = self
            .validate()
            .and_then(|()| matching(&self.objects, name, &asset.file))
            .and_then(|file| verify(file, &asset.digest))
            .and_then(|()| {
                self.objects
                    .delete_file(name, &asset.file)
                    .map_err(|_| INVALID_FILE.to_owned())
            });
        if result.is_err() && self.objects.rename_exclusive(name, &asset.digest).is_err() {
            log::warn!("清理中断且无法还原文件名，已保留副本，请检查原件目录");
        }
        self.objects
            .sync()
            .map_err(|_| "无法同步清理后的原件目录")?;
        result
    }
}
