use std::fs::{File, OpenOptions};
use std::io;
use std::os::windows::ffi::OsStrExt;
use std::os::windows::fs::{MetadataExt, OpenOptionsExt};
use std::os::windows::io::AsRawHandle;
use std::path::{Path, PathBuf};
use std::ptr::null;

use windows_sys::Win32::{
    Foundation::{ERROR_MORE_DATA, ERROR_SHARING_VIOLATION, ERROR_SUCCESS},
    Storage::FileSystem::{
        BY_HANDLE_FILE_INFORMATION, FILE_ATTRIBUTE_REPARSE_POINT, FILE_FLAG_OPEN_REPARSE_POINT,
        GetFileInformationByHandle,
    },
    System::RestartManager::{
        CCH_RM_SESSION_KEY, RM_PROCESS_INFO, RmEndSession, RmGetList, RmRebootReasonDetectedSelf,
        RmRegisterResources, RmStartSession,
    },
};

fn status(code: u32) -> io::Result<()> {
    if code == ERROR_SUCCESS {
        return Ok(());
    }
    Err(io::Error::from_raw_os_error(
        i32::try_from(code).map_err(io::Error::other)?,
    ))
}

// 只用 Restart Manager 查询运行同一程序的实例，不请求关闭或重启任何应用。
fn check_host(session: u32, host: &Path) -> io::Result<()> {
    let path: Vec<_> = host.as_os_str().encode_wide().chain([0]).collect();
    let files = [path.as_ptr()];
    // SAFETY: current_exe 的 UTF-16 路径以 NUL 结尾。指针数组和路径都在注册期间
    // 有效，文件数与数组长度一致，无其他资源。会话由本线程创建并在检查后关闭。
    status(unsafe { RmRegisterResources(session, 1, files.as_ptr(), 0, null(), 0, null()) })?;
    let mut needed = 0;
    let mut count = 1;
    let mut info = RM_PROCESS_INFO::default();
    let mut reasons = 0;
    // SAFETY: 输出参数分别独占且对齐，count 初始化为单个结构体的容量。
    // 同步调用后只在成功时读取，更多运行实例直接按占用处理。
    let code = unsafe { RmGetList(session, &mut needed, &mut count, &mut info, &mut reasons) };
    if code == ERROR_MORE_DATA {
        return Err(io::ErrorKind::WouldBlock.into());
    }
    status(code)?;
    let own = u32::try_from(RmRebootReasonDetectedSelf).map_err(io::Error::other)?;
    let identified = match count {
        0 => reasons == own,
        1 => info.Process.dwProcessId == std::process::id(),
        _ => false,
    };
    if !identified || reasons & !own != 0 {
        return Err(io::ErrorKind::WouldBlock.into());
    }
    Ok(())
}

fn exclusive_file(path: &Path) -> io::Result<File> {
    let result = OpenOptions::new()
        .read(true)
        .share_mode(0)
        .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
        .open(path);
    let file = match result {
        Err(e)
            if e.raw_os_error().and_then(|n| u32::try_from(n).ok())
                == Some(ERROR_SHARING_VIOLATION) =>
        {
            return Err(io::ErrorKind::WouldBlock.into());
        }
        result => result?,
    };
    let meta = file.metadata()?;
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    // SAFETY: 有效的打开句柄保持到同步查询返回；输出是独占且对齐的 Win32 结构体。
    if unsafe { GetFileInformationByHandle(file.as_raw_handle(), &mut info) } == 0 {
        return Err(io::Error::last_os_error());
    }
    if !meta.is_file()
        || meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0
        || info.nNumberOfLinks != 1
    {
        return Err(io::ErrorKind::InvalidData.into());
    }
    Ok(file)
}

pub(super) fn check(databases: &[PathBuf], host: Option<&Path>, _: bool) -> io::Result<()> {
    let _files = databases
        .iter()
        .map(|path| exclusive_file(path))
        .collect::<io::Result<Vec<_>>>()?;
    if let Some(host) = host {
        let mut session = 0;
        let mut key = vec![0; usize::try_from(CCH_RM_SESSION_KEY).map_err(io::Error::other)? + 1];
        // SAFETY: 两个独占输出缓冲区在同步调用期间有效。key 按 API 约定额外留出 NUL。
        status(unsafe { RmStartSession(&mut session, 0, key.as_mut_ptr()) })?;
        let result = check_host(session, host);
        // SAFETY: 本线程仅在创建会话成功后走到这里，无论查询成败都归还该会话一次。
        let closed = status(unsafe { RmEndSession(session) });
        result.and(closed)?;
    }
    Ok(())
}
