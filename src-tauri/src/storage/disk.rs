//! 原件只靠目录句柄和文件句柄定位。数据库中的摘要不能单独证明文件归属。
use std::fs::File;
use std::io::{self, ErrorKind, Read, Seek, Write};
use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};

use super::assets::{hash, valid_digest};
#[cfg(unix)]
pub(super) use super::unix_files::Directory;
#[cfg(unix)]
use super::unix_files::{identity, same_file};
#[cfg(windows)]
pub(super) use crate::windows_files::Directory;
#[cfg(windows)]
use crate::windows_files::{identity, same_file};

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
    recovery: Directory,
}

pub(super) struct Asset {
    pub(super) digest: String,
    file: File,
}

#[derive(PartialEq, Eq)]
pub(super) struct AssetStamp {
    id: String,
    modified: std::time::SystemTime,
    pub(super) bytes: u64,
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

    pub(super) fn stamp(&self) -> io::Result<AssetStamp> {
        let meta = self.file.metadata()?;
        Ok(AssetStamp {
            id: identity(&self.file)?,
            modified: meta.modified()?,
            bytes: meta.len(),
        })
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

fn unique_name(prefix: &str) -> Result<String, String> {
    let mut bytes = [0_u8; 16];
    getrandom::fill(&mut bytes).map_err(|_| "无法生成安全的文件名，请稍后重试。")?;
    Ok(format!("{prefix}-{:032x}", u128::from_ne_bytes(bytes)))
}

fn ensure_child(root: &Directory, name: &str) -> io::Result<Directory> {
    if let Err(error) = root.create_child(name) {
        if error.kind() != ErrorKind::AlreadyExists {
            return Err(error);
        }
    } else {
        root.sync()?;
    }
    root.child(name)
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
        let objects = ensure_child(&root, "objects")
            .map_err(|_| "无法打开原件目录，请检查目录及写入权限。")?;
        let recovery = ensure_child(&root, "recovery")
            .map_err(|_| "无法打开恢复目录，请检查目录及写入权限。")?;
        let disk = Self {
            path,
            root,
            objects,
            recovery,
        };
        disk.validate()?;
        Ok(disk)
    }

    // 恢复和已登记的活动库不能补建缺失的目录。
    pub(super) fn existing(base: &Path) -> Result<Self, String> {
        let root = Directory::open_root(base).map_err(|_| DIRECTORY_CHANGED)?;
        let disk = Self {
            path: base.canonicalize().map_err(|_| DIRECTORY_CHANGED)?,
            objects: root.child("objects").map_err(|_| DIRECTORY_CHANGED)?,
            recovery: root.child("recovery").map_err(|_| DIRECTORY_CHANGED)?,
            root,
        };
        disk.validate()?;
        Ok(disk)
    }

    pub(super) fn database(&self) -> PathBuf {
        self.path.join("pageloop.db")
    }

    pub(super) fn database_size(&self) -> Result<Option<u64>, String> {
        self.validate()?;
        let meta = match self.database().symlink_metadata() {
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
            Ok(meta) if meta.is_file() => meta,
            _ => return Err("无法检查本地资料库，请检查数据库路径及目录权限。".into()),
        };
        // Unix 下绝不自行打开再关闭 SQLite 文件，以免释放进程持有的数据库锁。
        #[cfg(unix)]
        if std::os::unix::fs::MetadataExt::nlink(&meta) != 1 {
            return Err("数据库存在额外硬链接，请恢复独立的数据库文件。".into());
        }
        #[cfg(windows)]
        self.root
            .open_file("pageloop.db")
            .map_err(|_| "请检查数据库文件的链接及权限。")?;
        Ok(Some(meta.len()))
    }

    pub(super) fn validate(&self) -> Result<(), String> {
        let current = || -> io::Result<bool> {
            Ok(self.root.same(&Directory::open_root(&self.path)?)?
                && self.objects.same(&self.root.child("objects")?)?
                && self.recovery.same(&self.root.child("recovery")?)?)
        };
        if !current().map_err(|_| DIRECTORY_CHANGED)? {
            return Err(DIRECTORY_CHANGED.into());
        }
        Ok(())
    }

    // SQLite 默认会新建缺失的数据库。资料仍在时先停止，让用户恢复配套数据库。
    pub(super) fn check_empty(&self) -> Result<(), String> {
        self.validate()?;
        for name in ["objects", "files", "recovery"] {
            let dir = match self.root.child(name) {
                Err(error) if error.kind() == ErrorKind::NotFound => continue,
                result => result.map_err(|_| DIRECTORY_CHANGED)?,
            };
            if dir
                .has_entries()
                .map_err(|_| "无法核对资料目录，请检查读取权限。")?
            {
                return Err("检测到已有原件，但资料库缺失或为空。请恢复配套数据库后重试。".into());
            }
        }
        Ok(())
    }

    pub(super) fn legacy(&self, relative: &str) -> Result<Vec<u8>, String> {
        self.validate()?;
        let Some(name) = relative.strip_prefix("files/") else {
            return Err(INVALID_FILE.into());
        };
        if matches!(name, "" | "." | "..") || name.contains(['/', '\\', ':', '\0']) {
            return Err(INVALID_FILE.into());
        }
        let dir = self.root.child("files").map_err(|_| DIRECTORY_CHANGED)?;
        let file = dir.open_file(name).map_err(|_| INVALID_FILE)?;
        read_bytes(file)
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

    // 从预估到复制之间也要核对身份。实际复制和复查共用同一只读句柄，
    // 两次都限制读取长度，遇到替换或改写时只停止，不处理原文件。
    pub(super) fn copy_asset(
        &self,
        digest: &str,
        expected: &AssetStamp,
        output: &mut impl Write,
    ) -> io::Result<()> {
        let invalid = ErrorKind::InvalidData;
        let mut asset = self.asset(digest).map_err(|_| invalid)?;
        if asset.stamp()? != *expected {
            return Err(invalid.into());
        }
        let mut hash = Sha256::new();
        let mut input = (&mut asset.file).take(expected.bytes);
        let mut buffer = [0; 64 * 1024];
        while input.limit() != 0 {
            let count = input.read(&mut buffer)?;
            if count == 0 {
                return Err(invalid.into());
            }
            let chunk = &buffer[..count];
            hash.update(chunk);
            output.write_all(chunk)?;
        }
        if format!("{:x}", hash.finalize()) != digest {
            return Err(invalid.into());
        }
        // 文件的长度和修改时间都可能被保留，仍需检查已经复制过去的部分。
        asset.file.rewind()?;
        let mut check = Sha256::new();
        let mut input = (&mut asset.file).take(expected.bytes);
        if io::copy(&mut input, &mut check)? != expected.bytes
            || format!("{:x}", check.finalize()) != digest
            || asset.stamp()? != *expected
        {
            return Err(invalid.into());
        }
        self.validate().map_err(|_| invalid)?;
        matching(&self.objects, digest, &asset.file).map_err(|_| invalid)?;
        Ok(())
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
        let name = unique_name("pending")?;
        let mut file = self
            .recovery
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
            matching(&self.recovery, &pending.name, &pending.file)?,
            digest,
        )?;
        self.recovery
            .move_exclusive(&pending.name, &self.objects, digest)
            .map_err(|_| "无法发布原件，请检查文件是否已存在及目录权限。")?;
        // 排他移动保证不覆盖目标，但不能保证移走的是预期的源文件。
        let result = matching(&self.objects, digest, &pending.file).and_then(|_| {
            self.objects
                .sync()
                .and_then(|()| self.recovery.sync())
                .map_err(|_| "无法同步原件目录，请检查磁盘状态。".into())
        });
        if let Err(error) = result {
            if self
                .objects
                .move_exclusive(digest, &self.recovery, &pending.name)
                .is_err()
            {
                log::warn!("发布失败后无法安全退回，请检查原件目录与恢复目录");
            }
            return Err(error);
        }
        Ok(Asset {
            digest: digest.into(),
            file: pending.file,
        })
    }

    // 只在用户重新提交相同字节时复用已移出的副本。未知项和受损项留在原处。
    fn pending(&self, digest: &str, data: &[u8]) -> Result<Pending, String> {
        match self.recovery.open_file(digest) {
            Ok(file) => {
                if verify(file.try_clone().map_err(|_| INVALID_FILE)?, digest).is_ok() {
                    return Ok(Pending {
                        name: digest.into(),
                        file,
                    });
                }
                log::warn!("恢复副本的内容无法确认，已保留并改用新上传的文件");
            }
            Err(error) if error.kind() == ErrorKind::NotFound => {}
            Err(_) => log::warn!("恢复副本无法打开，已保留并改用新上传的文件"),
        }
        self.stage(data)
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
                .publish(self.pending(digest, data)?, digest)
                .map(Added::Published),
            Err(_) => Err(INVALID_FILE.into()),
        }
    }

    // 先排他移出，再以实际移出的文件复核身份与内容。绝不按可被替换的名字永久删除。
    pub(super) fn retire(&self, asset: &Asset) -> Result<(), String> {
        self.validate()?;
        let digest = &asset.digest;
        match self.objects.move_exclusive(digest, &self.recovery, digest) {
            Ok(()) => self.finish_retirement(asset, digest),
            Err(error) if error.kind() == ErrorKind::AlreadyExists => {
                let name = unique_name(digest)?;
                self.objects
                    .move_exclusive(digest, &self.recovery, &name)
                    .map_err(|_| "无法移出无引用副本")?;
                self.finish_retirement(asset, &name)
            }
            Err(_) => Err("无法移出无引用副本".into()),
        }
    }

    fn finish_retirement(&self, asset: &Asset, name: &str) -> Result<(), String> {
        let result = matching(&self.recovery, name, &asset.file)
            .and_then(|file| verify(file, &asset.digest));
        if result.is_err()
            && self
                .recovery
                .move_exclusive(name, &self.objects, &asset.digest)
                .is_err()
        {
            log::warn!("原位置已占用或无法还原，请检查恢复目录");
        }
        self.recovery
            .sync()
            .and_then(|()| self.objects.sync())
            .map_err(|_| "无法同步清理后的目录")?;
        result
    }
}
