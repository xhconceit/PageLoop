//! 开发用离线校验入口。标准输入只提供备份字节，不启动桌面宿主，不打开活动库。
#![forbid(unsafe_code)]

use std::io::{self, IsTerminal, Write};
use std::path::Path;
use std::process::{Command, ExitCode, Stdio};

use app_lib::{BackupError, BackupReader, RestoreTrial};

fn frame(pipe: &mut impl Write, bytes: &[u8]) -> Result<(), BackupError> {
    let size = u32::try_from(bytes.len()).map_err(|_| BackupError::LimitExceeded)?;
    pipe.write_all(&size.to_le_bytes())?;
    pipe.write_all(bytes)?;
    Ok(())
}

fn send(
    reader: &mut BackupReader,
    mut trial: Option<&mut RestoreTrial>,
    mut pipe: impl Write,
) -> Result<(), BackupError> {
    let library = match trial.as_deref_mut() {
        Some(candidate) => serde_json::to_vec(&candidate.library()?),
        None => serde_json::to_vec(&reader.library()),
    }
    .map_err(|_| BackupError::InvalidLibrary)?;
    frame(&mut pipe, &library)?;
    let digests: Vec<_> = reader.referenced_digests().map(str::to_owned).collect();
    for digest in digests {
        let bytes = match trial.as_deref_mut() {
            Some(candidate) => candidate.read_asset(&digest)?,
            None => reader.read_asset(&digest)?,
        };
        frame(&mut pipe, &bytes)?;
    }
    Ok(())
}

fn check() -> Result<(), String> {
    let mut args = std::env::args_os().skip(1);
    let mode = args.next();
    if io::stdin().is_terminal()
        || args.next().is_some()
        || mode.as_ref().is_some_and(|arg| arg != "--preflight")
    {
        return Err("请使用 pnpm backup:check 或 pnpm backup:preflight 重定向输入备份。".into());
    }
    let mut reader = BackupReader::open(io::stdin().lock()).map_err(|e| e.to_string())?;
    let mut trial = mode
        .map(|_| RestoreTrial::offline(&mut reader))
        .transpose()
        .map_err(|e| e.to_string())?;
    let script =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../apps/web/scripts/validate-backup.mjs");
    let mut child = Command::new("node")
        .arg(script)
        .stdin(Stdio::piped())
        .spawn()
        .map_err(|_| "无法启动业务校验，请检查 Node.js 安装。")?;
    // 即使中途失败也要关闭写端并回收子进程。子进程提前拒绝时，保留业务错误。
    let sent = child
        .stdin
        .take()
        .ok_or(BackupError::Io)
        .and_then(|pipe| send(&mut reader, trial.as_mut(), pipe));
    let status = child.wait().map_err(|_| "未收到业务校验结果，请重试。")?;
    // 读取原件时超限或摘要不符也会让子进程收到半帧，优先报告原始原因。
    if let Err(error) = &sent
        && !matches!(error, BackupError::Io)
    {
        return Err(error.to_string());
    }
    match status.code() {
        Some(0) => sent.map_err(|e| e.to_string())?,
        Some(1) => return Err("教材、题库或学习记录未通过试读。".into()),
        _ => return Err("业务校验未完成，请检查依赖、Chromium 和运行资源。".into()),
    }
    if let Some(trial) = trial {
        let receipt = trial.finish().map_err(|e| e.to_string())?;
        let summary = serde_json::to_string(&receipt).map_err(|_| "无法生成预检摘要。")?;
        println!("{summary}");
    } else {
        let summary = serde_json::to_string(&reader.summary()).map_err(|_| "无法生成检查摘要。")?;
        println!("备份结构与业务试读通过。{summary}");
    }
    Ok(())
}

fn main() -> ExitCode {
    match check() {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("{error}");
            ExitCode::FAILURE
        }
    }
}
