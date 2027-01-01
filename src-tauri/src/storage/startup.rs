//! 桌面端固定打开应用目录下的 library，首次建库完成后才发布目录。
#[cfg(test)]
mod tests;

use super::{Storage, disk::Directory, new_uuid_v4};
use std::{fs, io, path::Path};

fn directory_error(error: io::Error) -> String {
    match error.kind() {
        io::ErrorKind::StorageFull | io::ErrorKind::QuotaExceeded => {
            "磁盘空间不足，请释放空间后重试。"
        }
        io::ErrorKind::PermissionDenied | io::ErrorKind::ReadOnlyFilesystem => {
            "无法访问资料目录，请检查目录权限后重试。"
        }
        _ => "无法打开本地资料库，请检查资料目录及数据库是否完整后重试。",
    }
    .to_owned()
}

impl Storage {
    pub(crate) fn managed(home: &Path) -> Result<Self, String> {
        fs::create_dir_all(home).map_err(directory_error)?;
        let dir = Directory::open_root(home).map_err(directory_error)?;
        let home = home.canonicalize().map_err(directory_error)?;
        if !dir
            .same(&Directory::open_root(&home).map_err(directory_error)?)
            .map_err(directory_error)?
        {
            return Err("应用目录已变化，请检查目录后重试。".into());
        }
        let library = home.join("library");
        match dir.child("library") {
            Ok(_) => return Self::existing(&library),
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(error) => return Err(directory_error(error)),
        }
        // 主库位置异常时不能在旁边建一个空库。悬空链接也算已有文件。
        match home.join("pageloop.db").symlink_metadata() {
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(error) => return Err(directory_error(error)),
            Ok(_) => return Err("数据库位置异常，请检查资料目录后重试。".into()),
        }

        let pending = format!(".library-{}.tmp", new_uuid_v4()?);
        dir.create_child(&pending).map_err(directory_error)?;
        // 关闭 SQLite 和目录句柄再移动。中断只会留下未发布的空库。
        drop(Self::create(&home.join(&pending))?);
        match dir.rename_exclusive(&pending, "library") {
            Ok(()) => dir.sync().map_err(directory_error)?,
            // 另一个进程已先完成初始化，只能打开它发布的库。
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {}
            Err(error) => return Err(directory_error(error)),
        }
        Self::existing(&library)
    }
}
