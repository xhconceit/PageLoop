#![forbid(unsafe_code)]

use std::sync::{Mutex, MutexGuard};

pub(super) const MAIN: &str = "main";

pub(super) fn require_main(label: &str) -> Result<(), String> {
    if label != MAIN {
        return Err("请在主窗口操作资料库。".into());
    }
    Ok(())
}

#[derive(Default, PartialEq)]
enum Phase {
    #[default]
    Loading,
    Loaded,
    Editing,
    Reloading,
    Maintaining,
}

// 只有主窗口能更新会话。读取清单成功后，还要等前端核对原件并接管保存。
#[derive(Default)]
pub(super) struct CloseGuard(Mutex<Phase>);

impl CloseGuard {
    fn phase(&self) -> Result<MutexGuard<'_, Phase>, String> {
        self.0
            .lock()
            .map_err(|_| "退出保护状态异常，请保留未保存内容并重启应用。".into())
    }

    pub(super) fn loaded(&self) -> Result<(), String> {
        let mut phase = self.phase()?;
        if *phase == Phase::Loading {
            *phase = Phase::Loaded;
        }
        Ok(())
    }

    pub(super) fn ready(&self) -> Result<(), String> {
        let mut phase = self.phase()?;
        if !matches!(*phase, Phase::Loaded | Phase::Editing) {
            return Err("资料库尚未加载成功，请重新读取。".into());
        }
        *phase = Phase::Editing;
        Ok(())
    }

    pub(super) fn require_editing(&self) -> Result<(), String> {
        if *self.phase()? != Phase::Editing {
            return Err("资料库未就绪，已停止保存，请重新读取。".into());
        }
        Ok(())
    }

    pub(super) fn allows_close(&self) -> bool {
        self.phase()
            .is_ok_and(|phase| matches!(*phase, Phase::Loading | Phase::Loaded))
    }

    pub(super) fn allows_navigation(&self) -> bool {
        self.phase()
            .is_ok_and(|phase| !matches!(*phase, Phase::Editing | Phase::Maintaining))
    }

    // 刷新请求获准后仍需拦截关窗，等主文档实际开始加载才重置。
    pub(super) fn reload(
        &self,
        dispatch: impl FnOnce() -> tauri::Result<()>,
    ) -> Result<(), String> {
        {
            let mut phase = self.phase()?;
            if *phase != Phase::Editing {
                return Err("暂时无法刷新，请等待资料库就绪。".into());
            }
            *phase = Phase::Reloading;
        }
        if dispatch().is_err() {
            let mut phase = self.phase()?;
            if *phase == Phase::Reloading {
                *phase = Phase::Editing;
            }
            return Err("无法刷新桌面窗口，请稍后重试。".into());
        }
        Ok(())
    }

    pub(super) fn maintain(&self) -> Result<Operation<'_>, String> {
        let mut phase = self.phase()?;
        if *phase != Phase::Loading {
            return Err("请等待当前维护任务结束。".into());
        }
        *phase = Phase::Maintaining;
        Ok(Operation(self))
    }

    pub(super) fn reset(&self) -> Result<(), String> {
        let mut phase = self.phase()?;
        if *phase != Phase::Maintaining {
            *phase = Phase::Loading;
        }
        Ok(())
    }
}

pub(super) struct Operation<'a>(&'a CloseGuard);

impl Drop for Operation<'_> {
    fn drop(&mut self) {
        match self.0.phase() {
            Ok(mut phase) => *phase = Phase::Loading,
            Err(_) => log::error!("维护任务结束，退出保护未能复位"),
        }
    }
}
