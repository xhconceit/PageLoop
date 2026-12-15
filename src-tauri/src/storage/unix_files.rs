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

pub(super) fn identity(file: &File) -> io::Result<String> {
    let meta = file.metadata()?;
    Ok(format!("{}:{}", meta.dev(), meta.ino()))
}

pub(super) fn available_space(path: &Path) -> io::Result<u64> {
    let stats = fs::statvfs(path)?;
    Ok(stats.f_bavail.saturating_mul(stats.f_frsize))
}

impl Directory {
    pub(super) fn identity(&self) -> io::Result<String> {
        identity(&self.0)
    }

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

    pub(super) fn private(&self) -> io::Result<bool> {
        let meta = self.0.metadata()?;
        Ok(meta.mode() & 0o077 == 0 && meta.uid() == rustix::process::geteuid().as_raw())
    }

    pub(super) fn matches_entries(
        &self,
        mut expected: std::collections::HashSet<&str>,
    ) -> io::Result<bool> {
        for entry in Dir::read_from(&self.0)? {
            let name = entry?;
            let bytes = name.file_name().to_bytes();
            if !matches!(bytes, b"." | b"..")
                && !std::str::from_utf8(bytes).is_ok_and(|name| expected.remove(name))
            {
                return Ok(false);
            }
        }
        Ok(expected.is_empty())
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
    pub(super) fn move_exclusive(
        &self,
        name: &str,
        to: &Self,
        destination: &str,
    ) -> io::Result<()> {
        fs::renameat_with(
            &self.0,
            name,
            &to.0,
            destination,
            fs::RenameFlags::NOREPLACE,
        )?;
        Ok(())
    }

    #[cfg(not(any(target_vendor = "apple", target_os = "linux", target_os = "android")))]
    pub(super) fn move_exclusive(&self, _: &str, _: &Self, _: &str) -> io::Result<()> {
        // 没有排他移动时不能退回到先检查再覆盖。
        Err(io::ErrorKind::Unsupported.into())
    }

    pub(super) fn sync(&self) -> io::Result<()> {
        self.0.sync_all()
    }
}
