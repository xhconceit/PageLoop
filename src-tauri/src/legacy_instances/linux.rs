use std::collections::HashSet;
use std::fs;
use std::io;
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};

use super::unix;

// 进程或描述符可能刚刚关闭。除此之外的失败（包括无权查看）都不能当作空闲。
fn still_present<T>(result: io::Result<T>) -> io::Result<Option<T>> {
    match result {
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        result => result.map(Some),
    }
}

fn check_processes(mut occupied: impl FnMut(&Path) -> io::Result<bool>) -> io::Result<()> {
    let user = rustix::process::geteuid().as_raw();
    let mut found_self = false;
    for entry in fs::read_dir("/proc")? {
        let entry = entry?;
        let Some(pid) = entry
            .file_name()
            .to_str()
            .and_then(|s| s.parse::<u32>().ok())
        else {
            continue;
        };
        if pid == std::process::id() {
            found_self = true;
        } else if still_present(entry.metadata())?.is_some_and(|m| m.uid() == user)
            && occupied(&entry.path())?
        {
            return Err(io::ErrorKind::WouldBlock.into());
        }
    }
    if !found_self {
        return Err(io::ErrorKind::Unsupported.into());
    }
    Ok(())
}

// 只比较打开对象的设备号和 inode，不读进程参数、文件名或文件内容。
fn holds_database(process: &Path, databases: &HashSet<(u64, u64)>) -> io::Result<bool> {
    let Some(descriptors) = still_present(fs::read_dir(process.join("fd")))? else {
        return Ok(false);
    };
    for fd in descriptors {
        if still_present(fs::metadata(fd?.path()))?
            .is_some_and(|m| databases.contains(&unix::id(&m)))
        {
            return Ok(true);
        }
    }
    Ok(false)
}

pub(super) fn check(databases: &[PathBuf], host: Option<&Path>, _: bool) -> io::Result<()> {
    if rustix::fs::statfs("/proc")?.f_type != rustix::fs::PROC_SUPER_MAGIC {
        return Err(io::ErrorKind::Unsupported.into());
    }
    unix::check_files(databases, |files| {
        let identities: HashSet<_> = files.iter().map(|file| file.identity).collect();
        let current = unix::id(&fs::metadata("/proc/self/exe")?);
        if let Some(host) = host
            && current != unix::id(&fs::metadata(host)?)
        {
            return Err(io::ErrorKind::InvalidData.into());
        }
        // 同一路径升级后仍在运行的旧映像带有内核追加的删除标记。
        let previous = host.map(|path| {
            let mut old = path.as_os_str().to_owned();
            old.push(" (deleted)");
            old
        });
        check_processes(|process| {
            if !identities.is_empty() && holds_database(process, &identities)? {
                return Ok(true);
            }
            let Some(previous) = &previous else {
                return Ok(false);
            };
            let exe = process.join("exe");
            let Some(meta) = still_present(fs::metadata(&exe))? else {
                return Ok(false);
            };
            Ok(unix::id(&meta) == current
                || (meta.nlink() == 0
                    && still_present(fs::read_link(exe))?
                        .is_some_and(|path| path.as_os_str() == previous)))
        })
    })
}
