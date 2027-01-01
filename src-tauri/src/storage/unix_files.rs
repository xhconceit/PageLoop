//! 文件名都是上层校验过的单个分量。从已打开的目录逐级查找，不再拼接路径重新解析父目录。
use std::fs::File;
use std::io;
use std::os::unix::fs::MetadataExt;
use std::path::Path;

use rustix::fs::{self, Dir, Mode, OFlags};

pub(super) struct Directory(File);

fn directory_flags() -> OFlags {
    OFlags::RDONLY | OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC
}

pub(super) fn same_file(a: &File, b: &File) -> io::Result<bool> {
    let a = a.metadata()?;
    let b = b.metadata()?;
    Ok((a.dev(), a.ino()) == (b.dev(), b.ino()))
}

impl Directory {
    pub(super) fn open_root(path: &Path) -> io::Result<Self> {
        Ok(Self(
            fs::open(path, directory_flags(), Mode::empty())?.into(),
        ))
    }

    pub(super) fn child(&self, name: &str) -> io::Result<Self> {
        Ok(Self(
            fs::openat(&self.0, name, directory_flags(), Mode::empty())?.into(),
        ))
    }

    pub(super) fn create_child(&self, name: &str) -> io::Result<()> {
        Ok(fs::mkdirat(&self.0, name, Mode::RWXU)?)
    }

    pub(super) fn same(&self, other: &Self) -> io::Result<bool> {
        same_file(&self.0, &other.0)
    }

    pub(super) fn has_entries(&self) -> io::Result<bool> {
        for entry in Dir::read_from(&self.0)? {
            if !matches!(entry?.file_name().to_bytes(), b"." | b"..") {
                return Ok(true);
            }
        }
        Ok(false)
    }

    pub(super) fn open_file(&self, name: &str) -> io::Result<File> {
        // 校验前打开 FIFO 也不能阻塞整个资料库。
        let flags =
            OFlags::RDONLY | OFlags::NOFOLLOW | OFlags::CLOEXEC | OFlags::NONBLOCK | OFlags::NOCTTY;
        let file = File::from(fs::openat(&self.0, name, flags, Mode::empty())?);
        let meta = file.metadata()?;
        if !meta.is_file() || meta.nlink() != 1 {
            return Err(io::ErrorKind::InvalidData.into());
        }
        Ok(file)
    }

    pub(super) fn create_file(&self, name: &str) -> io::Result<File> {
        let flags =
            OFlags::RDWR | OFlags::CREATE | OFlags::EXCL | OFlags::NOFOLLOW | OFlags::CLOEXEC;
        Ok(fs::openat(&self.0, name, flags, Mode::RUSR | Mode::WUSR)?.into())
    }

    #[cfg(any(target_vendor = "apple", target_os = "linux", target_os = "android"))]
    pub(super) fn rename_exclusive(&self, name: &str, destination: &str) -> io::Result<()> {
        fs::renameat_with(
            &self.0,
            name,
            &self.0,
            destination,
            fs::RenameFlags::NOREPLACE,
        )?;
        Ok(())
    }

    #[cfg(not(any(target_vendor = "apple", target_os = "linux", target_os = "android")))]
    pub(super) fn rename_exclusive(&self, _: &str, _: &str) -> io::Result<()> {
        // 没有排他移动时不能退回到先检查再覆盖。
        Err(io::ErrorKind::Unsupported.into())
    }

    // 只处理本次排他改名得到的随机名称。用目录句柄定位，不跟随符号链接。
    pub(super) fn delete_file(&self, name: &str, expected: &File) -> io::Result<()> {
        let held = fs::fstat(expected)?;
        let entry = fs::statat(&self.0, name, fs::AtFlags::SYMLINK_NOFOLLOW)?;
        if entry.st_nlink != 1 || (entry.st_dev, entry.st_ino) != (held.st_dev, held.st_ino) {
            return Err(io::ErrorKind::InvalidData.into());
        }
        Ok(fs::unlinkat(&self.0, name, fs::AtFlags::empty())?)
    }

    pub(super) fn sync(&self) -> io::Result<()> {
        self.0.sync_all()
    }
}
