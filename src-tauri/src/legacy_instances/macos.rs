use std::ffi::{CStr, CString, c_char, c_int, c_void};
use std::io;
use std::os::unix::ffi::OsStrExt;
use std::path::{Path, PathBuf};

use objc2_app_kit::NSRunningApplication;
use objc2_foundation::NSString;

use super::unix;
use crate::app_identity::{IDENTIFIER, LEGACY_IDENTIFIER};

unsafe extern "C" {
    fn proc_listpidspath(
        kind: u32,
        info: u32,
        path: *const c_char,
        flags: u32,
        buffer: *mut c_void,
        bytes: c_int,
    ) -> c_int;
}

// libproc.h 按文件查询持有者，返回写入的字节数。只需容纳自己和一个竞争者。
// 查询必须至少看到本进程持有的文件或可执行映像，空结果不能证明无人占用。
fn observe(path: &CStr) -> io::Result<Option<u32>> {
    const PROC_UID_ONLY: u32 = 4;
    let uid = rustix::process::geteuid().as_raw();
    let mut pids: [c_int; 2] = [0; 2];
    let bytes = c_int::try_from(size_of_val(&pids)).map_err(io::Error::other)?;
    // SAFETY: libSystem 的 C 接口同步借用以 NUL 结尾的路径。独占且对齐的 int 数组
    // 在调用期间有效，大小按字节传入。本次只查询当前用户与此文件匹配的进程。
    let used = unsafe {
        proc_listpidspath(
            PROC_UID_ONLY,
            uid,
            path.as_ptr(),
            0,
            pids.as_mut_ptr().cast(),
            bytes,
        )
    };
    if used < 0 {
        return Err(io::Error::last_os_error());
    }
    if used == 0 {
        return Ok(None);
    }
    if usize::try_from(used) != Ok(size_of::<c_int>()) {
        return Err(io::ErrorKind::WouldBlock.into());
    }
    Ok(Some(u32::try_from(pids[0]).map_err(io::Error::other)?))
}

fn confirm(mut read: impl FnMut() -> io::Result<Option<u32>>) -> io::Result<()> {
    // libproc 逐项查询描述符。另一个线程刚好关闭描述符时，系统可能跳过整个进程，
    // 包括本进程已固定的文件。只有空观察允许重查，须连续两次仅看到自己。
    // 一旦发现其他持有者或遇到查询错误，立即保留失败结果。
    const MAX_OBSERVATIONS: usize = 64;
    let mut saw_self = false;
    for _ in 0..MAX_OBSERVATIONS {
        match read()? {
            None => saw_self = false,
            Some(pid) if pid != std::process::id() => return Err(io::ErrorKind::WouldBlock.into()),
            Some(_) if saw_self => return Ok(()),
            Some(_) => saw_self = true,
        }
    }
    Err(io::ErrorKind::WouldBlock.into())
}

fn only_self(path: &Path) -> io::Result<()> {
    let path = CString::new(path.as_os_str().as_bytes())?;
    // 密集的文件操作可能持续多个观察周期。只在空结果后让出阻塞线程，
    // 避免反复扫描同一批正在关闭的描述符。正常的两次确认之间无需等待。
    let mut delay_ms = 1;
    confirm(|| {
        let pid = observe(&path)?;
        if pid.is_none() {
            std::thread::sleep(std::time::Duration::from_millis(delay_ms));
            delay_ms = (delay_ms * 2).min(8);
        }
        Ok(pid)
    })
}

fn identifiers(legacy: bool) -> impl Iterator<Item = &'static str> {
    std::iter::once(IDENTIFIER).chain(legacy.then_some(LEGACY_IDENTIFIER))
}

pub(super) fn check(databases: &[PathBuf], host: Option<&Path>, legacy: bool) -> io::Result<()> {
    unix::check_files(databases, |files| {
        for file in files {
            only_self(file.path)?;
        }
        let Some(host) = host else {
            return Ok(());
        };
        // 未打包的开发版本也要检查当前可执行文件。不同位置的已安装版本按
        // 共享资料目录的 Bundle ID 查找，避免漏掉尚未成功打开数据库的旧应用。
        only_self(host)?;
        let running = objc2::rc::autoreleasepool(|_| {
            let current = NSRunningApplication::currentApplication();
            identifiers(legacy).any(|identifier| {
                let id = NSString::from_str(identifier);
                NSRunningApplication::runningApplicationsWithBundleIdentifier(&id)
                    .iter()
                    .any(|app| app != current)
            })
        });
        if running {
            return Err(io::ErrorKind::WouldBlock.into());
        }
        Ok(())
    })
}

#[cfg(test)]
mod tests {
    use super::confirm;
    use std::{io, process};

    #[test]
    fn empty_observation_requires_new_consistent_observations() {
        let own = Some(process::id());
        let mut results = [None, own, None, own, own].into_iter();
        confirm(|| Ok(results.next().unwrap())).unwrap();
        assert!(results.next().is_none());
        assert!(confirm(|| Ok(None)).is_err());
    }

    #[test]
    fn intermittent_empty_results_during_concurrent_io_still_require_two_consecutive_matches() {
        let own = Some(process::id());
        // 并发重开和回退时，系统短暂漏掉了已固定的描述符。
        let transient = [
            None, own, None, None, None, None, None, None, own, None, None, own,
        ];
        let mut recovered = transient.into_iter().chain([None, own, own]);
        confirm(|| Ok(recovered.next().unwrap())).unwrap();
        assert!(recovered.next().is_none());

        let mut occupied = transient.into_iter().chain([Some(0), own, own]);
        let error = confirm(|| Ok(occupied.next().unwrap())).unwrap_err();
        assert_eq!(error.kind(), io::ErrorKind::WouldBlock);
        assert_eq!(occupied.next(), Some(own));
    }

    #[test]
    fn competing_pid_or_error_cannot_be_retried_away() {
        let own = Some(process::id());
        let mut results = [own, Some(0), own, own].into_iter();
        assert_eq!(
            confirm(|| Ok(results.next().unwrap())).unwrap_err().kind(),
            io::ErrorKind::WouldBlock
        );
        assert_eq!(results.len(), 2);
        assert_eq!(
            confirm(|| Err(io::ErrorKind::PermissionDenied.into()))
                .unwrap_err()
                .kind(),
            io::ErrorKind::PermissionDenied
        );
    }

    #[test]
    fn identifier_matches_desktop_storage_scope() {
        let config: serde_json::Value =
            serde_json::from_str(include_str!("../../tauri.conf.json")).unwrap();
        assert_eq!(config["identifier"], super::IDENTIFIER);
        assert_eq!(
            super::identifiers(false).collect::<Vec<_>>(),
            [super::IDENTIFIER]
        );
        assert_eq!(
            super::identifiers(true).collect::<Vec<_>>(),
            [super::IDENTIFIER, "com.tauri.dev"]
        );
    }
}
