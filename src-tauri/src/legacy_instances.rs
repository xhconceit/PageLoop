//! 旧版不会取得维护锁，甚至在 SQLite 空闲时也可能随时恢复写入。
//! 在维护阻塞任务中查询本地占用情况，不终止进程，不记录路径或进程信息。
use std::io;
use std::path::PathBuf;
use std::sync::OnceLock;

#[cfg(target_os = "linux")]
#[path = "legacy_instances/linux.rs"]
mod platform;
#[cfg(target_os = "macos")]
#[path = "legacy_instances/macos.rs"]
mod platform;
#[cfg(windows)]
#[path = "legacy_instances/windows.rs"]
mod platform;
#[cfg(all(test, any(target_os = "linux", target_os = "macos", windows)))]
mod tests;
#[cfg(any(target_os = "linux", target_os = "macos"))]
mod unix;

// 只有桌面入口登记自身。独立预检工具、测试宿主等不能按二进制文件误判为桌面实例。
static DESKTOP_HOST: OnceLock<()> = OnceLock::new();

pub(crate) fn register_desktop_host() {
    DESKTOP_HOST.get_or_init(|| ());
}

// 调用方已持有跨进程独占锁，仅传入已确认存在的库，且已关闭对应连接。排查后仍需核对
// 确认时的目录和文件身份以及提交点。单次系统查询不能阻止不遵守锁的程序随后启动。
pub(crate) fn ensure_absent(databases: &[PathBuf]) -> io::Result<()> {
    let host = DESKTOP_HOST
        .get()
        .map(|()| std::env::current_exe())
        .transpose()?;
    platform::check(databases, host.as_deref())
}

#[cfg(not(any(target_os = "linux", target_os = "macos", windows)))]
mod platform {
    use std::{
        io,
        path::{Path, PathBuf},
    };

    pub(super) fn check(_: &[PathBuf], _: Option<&Path>) -> io::Result<()> {
        Err(io::ErrorKind::Unsupported.into())
    }
}
