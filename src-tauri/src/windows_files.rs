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
    FILE_SHARE_READ, FILE_SHARE_WRITE, FileIdInfo, GetDiskFreeSpaceExW, GetFileInformationByHandle,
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
    pub(crate) fn identity(&self) -> io::Result<String> {
        identity(&self.handle)
    }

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

    pub(crate) fn create_private_child(&self, name: &str) -> io::Result<()> {
        privacy::create(&self.entry(name)?)
    }

    pub(crate) fn private(&self) -> io::Result<bool> {
        privacy::private(&self.handle)
    }

    pub(crate) fn same(&self, other: &Self) -> io::Result<bool> {
        same_file(&self.handle, &other.handle)
    }

    pub(crate) fn has_entries(&self) -> io::Result<bool> {
        Ok(fs::read_dir(&self.path)?.next().transpose()?.is_some())
    }

    pub(crate) fn matches_entries(
        &self,
        mut expected: std::collections::HashSet<&str>,
    ) -> io::Result<bool> {
        for entry in fs::read_dir(&self.path)? {
            if !entry?
                .file_name()
                .to_str()
                .is_some_and(|name| expected.remove(name))
            {
                return Ok(false);
            }
        }
        Ok(expected.is_empty())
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
        Ok(file)
    }

    pub(crate) fn move_exclusive(
        &self,
        name: &str,
        to: &Self,
        destination: &str,
    ) -> io::Result<()> {
        let from = wide(&self.entry(name)?);
        let to = wide(&to.entry(destination)?);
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

pub(crate) fn available_space(path: &Path) -> io::Result<u64> {
    let path = wide(path);
    let mut available = 0;
    // SAFETY: 私有临时目录或已打开的目标目录。宽字符串以 NUL 结尾且存活到同步调用返回，
    // 可用字节数独占写入本地 u64，两个可选输出不使用。
    let ok = unsafe {
        GetDiskFreeSpaceExW(
            path.as_ptr(),
            &mut available,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
        )
    };
    if ok == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(available)
}

pub(crate) fn identity(file: &File) -> io::Result<String> {
    let id = file_id(file)?;
    Ok(format!(
        "{}:{:032x}",
        id.VolumeSerialNumber,
        u128::from_le_bytes(id.FileId.Identifier)
    ))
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

// 预检目录不能先继承共享 TEMP 的权限再收紧。创建时即拒绝上级继承，
// 让唯一一条当前用户的授权应用于目录自身、各级子目录及其中的文件。
mod privacy {
    use std::fs::File;
    use std::io;
    use std::mem::{offset_of, size_of_val};
    use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
    use std::path::Path;
    use std::ptr::null_mut;

    use windows_sys::Win32::{
        Foundation::{ERROR_SUCCESS, LocalFree},
        Security::{
            ACCESS_ALLOWED_ACE, ACE_HEADER, ACL, ACL_REVISION, AddAccessAllowedAceEx,
            Authorization::{GetSecurityInfo, SE_FILE_OBJECT},
            CONTAINER_INHERIT_ACE, DACL_SECURITY_INFORMATION, EqualSid, GetAce, GetLengthSid,
            GetSecurityDescriptorControl, GetTokenInformation, InitializeAcl,
            InitializeSecurityDescriptor, IsValidAcl, OBJECT_INHERIT_ACE,
            OWNER_SECURITY_INFORMATION, PSECURITY_DESCRIPTOR, PSID, SE_DACL_PRESENT,
            SE_DACL_PROTECTED, SE_SID, SECURITY_ATTRIBUTES, SECURITY_DESCRIPTOR,
            SetSecurityDescriptorControl, SetSecurityDescriptorDacl, SetSecurityDescriptorOwner,
            TOKEN_QUERY, TokenUser,
        },
        Storage::FileSystem::{CreateDirectoryW, FILE_ALL_ACCESS},
        System::{
            SystemServices::{
                ACCESS_ALLOWED_ACE_TYPE, SE_TOKEN_USER, SECURITY_DESCRIPTOR_REVISION,
            },
            Threading::{GetCurrentProcess, OpenProcessToken},
        },
    };

    const INHERIT: u32 = CONTAINER_INHERIT_ACE | OBJECT_INHERIT_ACE;
    const SID_OFFSET: usize = offset_of!(ACCESS_ALLOWED_ACE, SidStart);
    const ACL_WORDS: usize =
        (size_of::<ACL>() + SID_OFFSET + size_of::<SE_SID>()).div_ceil(size_of::<u32>());

    fn size<T>(value: &T) -> io::Result<u32> {
        u32::try_from(size_of_val(value)).map_err(io::Error::other)
    }

    // 返回的 SID 指向调用方栈上的 buffer，只能在该缓冲区未移动、未修改时使用。
    fn user(buffer: &mut SE_TOKEN_USER) -> io::Result<PSID> {
        let mut raw = null_mut();
        // SAFETY: 进程伪句柄仅在本次同步查询中借用，输出位置独占且与 HANDLE 对齐。
        if unsafe { OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut raw) } == 0 {
            return Err(io::Error::last_os_error());
        }
        // SAFETY: 成功的 OpenProcessToken 交付一个新令牌句柄，唯一所有权交给 OwnedHandle。
        let token = unsafe { OwnedHandle::from_raw_handle(raw) };
        let mut written = 0;
        let capacity = size(buffer)?;
        // SAFETY: SE_TOKEN_USER 为 TOKEN_USER 及最长 SID 提供对齐的独占空间。
        // 令牌、缓冲区和写入长度变量在 Win32 同步调用期间均有效。
        if unsafe {
            GetTokenInformation(
                token.as_raw_handle(),
                TokenUser,
                std::ptr::from_mut(buffer).cast(),
                capacity,
                &mut written,
            )
        } == 0
        {
            return Err(io::Error::last_os_error());
        }
        // SAFETY: 成功查询 TokenUser 后联合体首项为 TOKEN_USER，其 SID 由系统写入 buffer。
        let sid = unsafe { buffer.Anonymous1.TokenUser.User.Sid };
        if sid.is_null() {
            return Err(io::ErrorKind::InvalidData.into());
        }
        Ok(sid)
    }

    pub(super) fn create(path: &Path) -> io::Result<()> {
        let mut token = SE_TOKEN_USER::default();
        let sid = user(&mut token)?;
        let mut words = [0_u32; ACL_WORDS];
        let capacity = size(&words)?;
        let acl = words.as_mut_ptr().cast();
        let mut descriptor = SECURITY_DESCRIPTOR::default();
        let sd = (&raw mut descriptor).cast();
        // SAFETY: 栈上 DWORD 数组能容纳 ACL 头、允许项和最大 SID。Win32 按顺序
        // 初始化各结构，任一步失败立刻停止。绝对描述符引用的 ACL 和用户 SID
        // 在下方同步创建完成前保持有效且不移动，不将指针转交给其他线程。
        if unsafe {
            InitializeAcl(acl, capacity, ACL_REVISION) == 0
                || AddAccessAllowedAceEx(acl, ACL_REVISION, INHERIT, FILE_ALL_ACCESS, sid) == 0
                || InitializeSecurityDescriptor(sd, SECURITY_DESCRIPTOR_REVISION) == 0
                || SetSecurityDescriptorOwner(sd, sid, 0) == 0
                || SetSecurityDescriptorDacl(sd, 1, acl, 0) == 0
                || SetSecurityDescriptorControl(sd, SE_DACL_PROTECTED, SE_DACL_PROTECTED) == 0
        } {
            return Err(io::Error::last_os_error());
        }
        let attributes = SECURITY_ATTRIBUTES {
            nLength: u32::try_from(size_of::<SECURITY_ATTRIBUTES>()).map_err(io::Error::other)?,
            lpSecurityDescriptor: sd,
            bInheritHandle: 0,
        };
        let path = super::wide(path);
        // SAFETY: 目录组件已校验。UTF-16 路径带终止 NUL，属性及上面构造的描述符
        // 均存活至 CreateDirectoryW 返回，系统不会接管这些缓冲区。
        if unsafe { CreateDirectoryW(path.as_ptr(), &attributes) } == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(())
    }

    struct Descriptor(PSECURITY_DESCRIPTOR);

    impl Drop for Descriptor {
        fn drop(&mut self) {
            // SAFETY: 只释放 GetSecurityInfo 成功返回的整体分配。内部的 SID、DACL 和
            // ACE 均借用这块内存，不单独释放，且在本次析构前已结束使用。
            if !unsafe { LocalFree(self.0) }.is_null() {
                log::warn!("预检目录的权限信息释放失败");
            }
        }
    }

    struct Access {
        protected: bool,
        flags: u32,
    }

    pub(super) fn private(file: &File) -> io::Result<bool> {
        Ok(user_access(file)?.is_some_and(|access| access.protected && access.flags == INHERIT))
    }

    fn user_access(file: &File) -> io::Result<Option<Access>> {
        let mut token = SE_TOKEN_USER::default();
        let sid = user(&mut token)?;
        let (mut owner, mut acl, mut raw) = (null_mut(), null_mut(), null_mut());
        // SAFETY: 借用实际文件或目录句柄，同步调用拥有三个独立、对齐的输出位置。
        // 返回的所有者和 DACL 均属于同一次分配，成功后立即交给 Descriptor 管理。
        let code = unsafe {
            GetSecurityInfo(
                file.as_raw_handle(),
                SE_FILE_OBJECT,
                OWNER_SECURITY_INFORMATION | DACL_SECURITY_INFORMATION,
                &mut owner,
                null_mut(),
                &mut acl,
                null_mut(),
                &mut raw,
            )
        };
        if code != ERROR_SUCCESS {
            return Err(io::Error::from_raw_os_error(
                i32::try_from(code).map_err(io::Error::other)?,
            ));
        }
        let sd = Descriptor(raw);
        if sd.0.is_null() || owner.is_null() || acl.is_null() {
            return Ok(None);
        }
        let (mut control, mut revision) = (0, 0);
        // SAFETY: 描述符由系统返回且由 sd 持有，两个输出变量独占、对齐并存活至调用结束。
        if unsafe { GetSecurityDescriptorControl(sd.0, &mut control, &mut revision) } == 0 {
            return Err(io::Error::last_os_error());
        }
        if control & SE_DACL_PRESENT == 0 {
            return Ok(None);
        }
        // SAFETY: 系统返回的两个 SID 各自绑定到仍存活的 token 和 sd，ACL 有效才读取其头。
        if unsafe { EqualSid(owner, sid) == 0 || IsValidAcl(acl) == 0 || (*acl).AceCount != 1 } {
            return Ok(None);
        }
        let mut ace = null_mut();
        // SAFETY: 已验证 ACL 含唯一条目，下标零有效。输出指针借用 sd 持有的内存。
        if unsafe { GetAce(acl, 0, &mut ace) } == 0 {
            return Err(io::Error::last_os_error());
        }
        // SAFETY: 成功取得的条目至少含一个对齐的 ACE_HEADER。令牌中的 SID 仍有效。
        let (header, len) = unsafe { (*ace.cast::<ACE_HEADER>(), GetLengthSid(sid)) };
        let len = usize::try_from(len).map_err(io::Error::other)?;
        if u32::from(header.AceType) != ACCESS_ALLOWED_ACE_TYPE
            || usize::from(header.AceSize) != SID_OFFSET + len
        {
            return Ok(None);
        }
        // SAFETY: 已核实条目类型及长度。从 SidStart 开始的 len 个字节属于此 ACE，
        // 两段 SID 内存在比较期间均有效。按固定长度比对，避免按外部 SID 内的长度越界。
        let matches = unsafe {
            (*ace.cast::<ACCESS_ALLOWED_ACE>()).Mask == FILE_ALL_ACCESS
                && std::slice::from_raw_parts(ace.cast::<u8>().add(SID_OFFSET), len)
                    == std::slice::from_raw_parts(sid.cast::<u8>(), len)
        };
        Ok(matches.then_some(Access {
            protected: control & SE_DACL_PROTECTED != 0,
            flags: u32::from(header.AceFlags),
        }))
    }

    #[cfg(test)]
    #[test]
    fn private_root_protects_both_database_and_nested_files() {
        use super::Directory;
        use windows_sys::Win32::Security::INHERITED_ACE;

        let dir = tempfile::tempdir().unwrap();
        let base = Directory::open_root(dir.path()).unwrap();
        base.create_private_child("candidate").unwrap();
        let root = base.child("candidate").unwrap();
        assert!(root.private().unwrap());
        assert!(base.create_private_child("candidate").is_err());
        root.create_child("objects").unwrap();
        let objects = root.child("objects").unwrap();
        let database = root.create_file("pageloop.db").unwrap();
        let asset = objects.create_file("book").unwrap();
        // 系统可以省略继承来源标记，但继承范围和唯一授权对象必须相同。
        let flags = |file: &File| user_access(file).unwrap().unwrap().flags & !INHERITED_ACE;
        assert_eq!(flags(&objects.handle), INHERIT);
        assert_eq!(flags(&database), 0);
        assert_eq!(flags(&asset), 0);
    }
}
