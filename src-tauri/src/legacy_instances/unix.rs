use std::fs::{self, File, Metadata};
use std::io;
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};

use rustix::fs::{Mode, OFlags};

pub(super) fn id(meta: &Metadata) -> (u64, u64) {
    (meta.dev(), meta.ino())
}

pub(super) struct Pinned<'a> {
    pub(super) path: &'a Path,
    pub(super) identity: (u64, u64),
    _file: File,
}

fn pin(path: &Path) -> io::Result<Pinned<'_>> {
    let before = fs::symlink_metadata(path)?;
    if !before.is_file() || before.nlink() != 1 {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let flags =
        OFlags::RDONLY | OFlags::CLOEXEC | OFlags::NOFOLLOW | OFlags::NONBLOCK | OFlags::NOCTTY;
    let file = File::from(rustix::fs::open(path, flags, Mode::empty())?);
    let identity = id(&file.metadata()?);
    if id(&before) != identity {
        return Err(io::ErrorKind::InvalidData.into());
    }
    Ok(Pinned {
        path,
        identity,
        _file: file,
    })
}

// 同时固定所有已知数据库。整次查询前后都核对身份，拒绝链接和中途替换。
pub(super) fn check_files(
    paths: &[PathBuf],
    check: impl FnOnce(&[Pinned<'_>]) -> io::Result<()>,
) -> io::Result<()> {
    let files = paths
        .iter()
        .map(|path| pin(path))
        .collect::<io::Result<Vec<_>>>()?;
    check(&files)?;
    for file in files {
        let after = fs::symlink_metadata(file.path)?;
        if after.nlink() != 1 || id(&after) != file.identity {
            return Err(io::ErrorKind::InvalidData.into());
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::{fs, os::unix::fs::symlink};

    use super::check_files;

    #[test]
    fn rejects_replacement_during_inspection_and_dangling_links() {
        let dir = tempfile::tempdir().unwrap();
        let db = dir.path().join("pageloop.db");
        let original = dir.path().join("original");
        fs::write(&db, b"content").unwrap();
        let result = check_files(std::slice::from_ref(&db), |_| {
            fs::rename(&db, &original)?;
            fs::write(&db, b"content")
        });
        assert!(result.is_err());
        assert_eq!(fs::read(&original).unwrap(), b"content");
        assert_eq!(fs::read(db).unwrap(), b"content");
        let alias = dir.path().join("alias");
        symlink("missing", &alias).unwrap();
        assert!(check_files(&[alias], |_| Ok(())).is_err());
    }
}
