//! Windows 文件操作。调用方在阻塞任务中持有目录，移动前后用打开的句柄核验文件身份。

use std::fs::{self, File, OpenOptions};
use std::io;
use std::os::windows::ffi::OsStrExt;
use std::os::windows::fs::{MetadataExt, OpenOptionsExt};
use std::os::windows::io::AsRawHandle;
use std::path::{Component, Path, PathBuf};

use windows_sys::Win32::Storage::FileSystem::{
    BY_HANDLE_FILE_INFORMATION, FILE_ATTRIBUTE_DIRECTORY, FILE_ATTRIBUTE_REPARSE_POINT,
    FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT, FILE_ID_INFO, FILE_SHARE_DELETE,
    FILE_SHARE_READ, FILE_SHARE_WRITE, FileIdInfo, GetFileInformationByHandle,
    GetFileInformationByHandleEx, MOVEFILE_WRITE_THROUGH, MoveFileExW,
};

pub(crate) struct Directory {
    path: PathBuf,
    handle: File,
    // OPEN_REPARSE_POINT 只约束末级。逐层打开并拒绝共享删除，防止替换父目录后重定向操作。
    _parents: Vec<File>,
}

fn open_directory(path: &Path) -> io::Result<File> {
    let file = OpenOptions::new()
        .read(true)
        .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE)
        .custom_flags(FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT)
        .open(path)?;
    let metadata = file.metadata()?;
    if !metadata.is_dir() || metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
        return Err(io::Error::other("资料目录不是普通目录"));
    }
    Ok(file)
}

impl Directory {
    pub(crate) fn open_root(path: &Path) -> io::Result<Self> {
        if !path.is_absolute() || path.components().any(|c| c == Component::ParentDir) {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        let parents: Vec<_> = path.ancestors().skip(1).collect();
        let parents = parents
            .into_iter()
            .rev()
            .map(open_directory)
            .collect::<io::Result<_>>()?;
        Ok(Self {
            path: path.to_owned(),
            handle: open_directory(path)?,
            _parents: parents,
        })
    }

    fn entry(&self, name: &str) -> io::Result<PathBuf> {
        if name.is_empty() || name.contains(['/', '\\', ':', '\0']) || name.ends_with(['.', ' ']) {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        Ok(self.path.join(name))
    }

    pub(crate) fn child(&self, name: &str) -> io::Result<Self> {
        Self::open_root(&self.entry(name)?)
    }

    pub(crate) fn create_child(&self, name: &str) -> io::Result<()> {
        fs::create_dir(self.entry(name)?)
    }

    pub(crate) fn same(&self, other: &Self) -> io::Result<bool> {
        same_file(&self.handle, &other.handle)
    }

    pub(crate) fn has_entries(&self) -> io::Result<bool> {
        Ok(fs::read_dir(&self.path)?.next().transpose()?.is_some())
    }

    pub(crate) fn open_file(&self, name: &str) -> io::Result<File> {
        self.file(name, false)
    }

    pub(crate) fn create_file(&self, name: &str) -> io::Result<File> {
        self.file(name, true)
    }

    fn file(&self, name: &str, create: bool) -> io::Result<File> {
        let file = OpenOptions::new()
            .read(true)
            .write(create)
            .create_new(create)
            .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
            .open(self.entry(name)?)?;
        check_file(&file)?;
        Ok(file)
    }

    pub(crate) fn delete_file(&self, name: &str, expected: &File) -> io::Result<()> {
        use windows_sys::Win32::Storage::FileSystem::{
            DELETE, FILE_DISPOSITION_INFO, FILE_READ_ATTRIBUTES, FileDispositionInfo,
            SetFileInformationByHandle,
        };

        let file = OpenOptions::new()
            .access_mode(DELETE | FILE_READ_ATTRIBUTES)
            .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
            .open(self.entry(name)?)?;
        check_file(&file)?;
        if !same_file(expected, &file)? {
            return Err(io::ErrorKind::InvalidData.into());
        }
        let info = FILE_DISPOSITION_INFO { DeleteFile: true };
        let size = u32::try_from(size_of::<FILE_DISPOSITION_INFO>()).map_err(io::Error::other)?;
        // SAFETY: 已核对的句柄持有 DELETE 权限，调用期间保持打开。输入指针指向
        // 与 FileDispositionInfo 类型及大小匹配的结构体，同步调用期间有效。
        let ok = unsafe {
            SetFileInformationByHandle(
                file.as_raw_handle(),
                FileDispositionInfo,
                std::ptr::from_ref(&info).cast(),
                size,
            )
        };
        if ok == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(())
    }

    pub(crate) fn rename_exclusive(&self, name: &str, destination: &str) -> io::Result<()> {
        let from = wide(&self.entry(name)?);
        let to = wide(&self.entry(destination)?);
        // SAFETY: 目录与文件名均已排除内部 NUL。两个以 NUL 结尾的 UTF-16 缓冲区
        // 在同步调用返回前保持有效，Win32 仅读取这些指针。未允许替换目标或跨卷复制。
        if unsafe { MoveFileExW(from.as_ptr(), to.as_ptr(), MOVEFILE_WRITE_THROUGH) } == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(())
    }

    pub(crate) fn sync(&self) -> io::Result<()> {
        // Windows 没有目录 fsync。调用方先同步文件内容，移动时使用 MOVEFILE_WRITE_THROUGH。
        Ok(())
    }
}

fn wide(path: &Path) -> Vec<u16> {
    path.as_os_str().encode_wide().chain([0]).collect()
}

fn file_id(file: &File) -> io::Result<FILE_ID_INFO> {
    let mut id = FILE_ID_INFO::default();
    let size = u32::try_from(size_of::<FILE_ID_INFO>()).map_err(io::Error::other)?;
    // SAFETY: 借用的句柄在同步调用期间有效。FileIdInfo 对应 FILE_ID_INFO，
    // 输出指针来自独占且对齐的本地结构体，提供的字节数与结构体大小一致。
    let ok = unsafe {
        GetFileInformationByHandleEx(
            file.as_raw_handle(),
            FileIdInfo,
            std::ptr::from_mut(&mut id).cast(),
            size,
        )
    };
    if ok == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(id)
}

pub(crate) fn same_file(a: &File, b: &File) -> io::Result<bool> {
    let a = file_id(a)?;
    let b = file_id(b)?;
    Ok(a.VolumeSerialNumber == b.VolumeSerialNumber && a.FileId.Identifier == b.FileId.Identifier)
}

fn check_file(file: &File) -> io::Result<()> {
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    // SAFETY: 文件在调用期间保持打开。输出指针独占且对齐，类型与 Win32 的同步接口一致。
    if unsafe { GetFileInformationByHandle(file.as_raw_handle(), &mut info) } == 0 {
        return Err(io::Error::last_os_error());
    }
    if info.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT) != 0
        || info.nNumberOfLinks != 1
    {
        return Err(io::Error::other("原件必须是没有额外链接的普通文件"));
    }
    Ok(())
}
