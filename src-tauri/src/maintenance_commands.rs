//! 维护进程没有普通资料库或保存命令的授权。选择文件只在宿主进行。
#![forbid(unsafe_code)]
use crate::{
    lifecycle::{CloseGuard, require_main},
    storage::{
        Storage,
        maintenance::{Maintenance, Receipt, Review, Status},
        publication::{Backups, Error},
    },
};
use once_cell::sync::OnceCell;
use std::path::Path;
use std::process::Command;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager};

pub(super) const FLAG: &str = "--pageloop-maintenance";
#[derive(Default)]
struct Page {
    token: Arc<()>,
    session: Option<Maintenance>,
}

#[derive(Default)]
pub(super) struct Host(Mutex<Page>);

impl Host {
    pub(super) fn reset(&self) {
        if let Ok(mut page) = self.0.lock() {
            // WebView 崩溃时旧任务可能还在阻塞线程上。令其无法归还上一页的授权。
            *page = Page::default();
        }
    }

    fn take(&self) -> Result<(Arc<()>, Maintenance), Error> {
        let mut page = self.0.lock().map_err(|_| Error::Io)?;
        Ok((page.token.clone(), page.session.take().unwrap_or_default()))
    }

    fn restore(&self, token: &Arc<()>, session: Maintenance) -> Result<(), Error> {
        let mut page = self.0.lock().map_err(|_| Error::Io)?;
        if !Arc::ptr_eq(token, &page.token) {
            return Err(Error::Uncertain);
        }
        page.session = Some(session);
        Ok(())
    }
}

fn launch(app: &AppHandle, maintenance: bool) -> Result<(), Error> {
    let mut command = Command::new(std::env::current_exe()?);
    if maintenance {
        command.arg(FLAG);
    }
    // 不继承当前模式参数，不在同一进程中复用任何连接或订阅。
    let child = app.state::<OnceCell<std::process::Child>>();
    child.get_or_try_init(|| command.spawn())?;
    app.state::<CloseGuard>().reset().map_err(|_| Error::Io)?;
    app.exit(0);
    Ok(())
}

#[tauri::command]
pub(super) fn enter_maintenance(view: tauri::Webview) -> Result<(), Error> {
    require_main(view.label()).map_err(|_| Error::Permission)?;
    let app = view.app_handle();
    if app.try_state::<Host>().is_some() {
        return Err(Error::Permission);
    }
    app.state::<Backups>()
        .require_idle()
        .map_err(|_| Error::Busy)?;
    launch(app, true)
}

#[tauri::command]
pub(super) async fn acknowledge_recovery(
    view: tauri::Webview,
    operation_id: String,
    generation: String,
) -> Result<(), Error> {
    require_main(view.label()).map_err(|_| Error::Permission)?;
    let app = view.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<CloseGuard>()
            .require_editing()
            .map_err(|_| Error::Permission)?;
        let slot = app
            .try_state::<OnceCell<Storage>>()
            .ok_or(Error::Permission)?;
        slot.get()
            .ok_or(Error::Permission)?
            .acknowledge_recovery(&operation_id, &generation)
    })
    .await
    .map_err(|_| Error::Uncertain)?
}

async fn run<T: Send + 'static>(
    view: tauri::Webview,
    work: impl FnOnce(&mut Maintenance, &Path) -> Result<T, Error> + Send + 'static,
) -> Result<T, Error> {
    require_main(view.label()).map_err(|_| Error::Permission)?;
    let app = view.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let host = app.try_state::<Host>().ok_or(Error::Permission)?;
        let guard = app.state::<CloseGuard>();
        let _operation = guard.maintain().map_err(|_| Error::Busy)?;
        let path = app
            .path()
            .app_local_data_dir()
            .map_err(|_| Error::Permission)?;
        // 不在原生选择器、I/O 或等待回调期间持有同步锁。
        let (token, mut session) = host.take()?;
        let result = work(&mut session, &path);
        host.restore(&token, session)?;
        result
    })
    .await
    .map_err(|_| Error::Uncertain)?
}

#[tauri::command]
pub(super) async fn maintenance_status(view: tauri::Webview) -> Result<Status, Error> {
    run(view, |session, path| session.status(path)).await
}

#[tauri::command]
pub(super) async fn choose_recovery(view: tauri::Webview) -> Result<Option<String>, Error> {
    run(view, |session, path| {
        session.choose(path, || {
            rfd::FileDialog::new()
                .set_title("选择 PageLoop 备份进行整库恢复")
                .add_filter("PageLoop ZIP", &["zip"])
                .pick_file()
        })
    })
    .await
}

#[tauri::command]
pub(super) async fn choose_rollback(
    view: tauri::Webview,
    generation: String,
) -> Result<String, Error> {
    run(view, move |session, path| {
        session.rollback(path, &generation)
    })
    .await
}

#[tauri::command]
pub(super) async fn prepare_recovery(
    view: tauri::Webview,
    operation_id: String,
) -> Result<Review, Error> {
    run(view, move |session, path| {
        session.prepare(path, &operation_id)
    })
    .await
}

#[tauri::command]
pub(super) async fn load_recovery(
    view: tauri::Webview,
    operation_id: String,
) -> Result<serde_json::Value, Error> {
    run(view, move |session, _| session.load(&operation_id)).await
}

#[tauri::command]
pub(super) async fn read_recovery_asset(
    view: tauri::Webview,
    operation_id: String,
    digest: String,
) -> Result<String, Error> {
    run(view, move |session, _| {
        session.asset(&operation_id, &digest)
    })
    .await
}

#[tauri::command]
pub(super) async fn finish_recovery(
    view: tauri::Webview,
    operation_id: String,
    sha256: String,
) -> Result<Review, Error> {
    run(view, move |session, path| {
        session.finish(path, &operation_id, &sha256)
    })
    .await
}

#[tauri::command]
pub(super) async fn commit_recovery(
    view: tauri::Webview,
    operation_id: String,
    generation: String,
    sha256: String,
    confirm_empty: bool,
) -> Result<Receipt, Error> {
    run(view, move |session, path| {
        session.commit(path, &operation_id, &generation, &sha256, confirm_empty)
    })
    .await
}

#[tauri::command]
pub(super) async fn recovery_result(
    view: tauri::Webview,
    operation_id: String,
) -> Result<Option<Receipt>, Error> {
    run(view, move |session, path| {
        session.result(path, &operation_id)
    })
    .await
}

#[tauri::command]
pub(super) async fn cancel_recovery(
    view: tauri::Webview,
    operation_id: String,
) -> Result<(), Error> {
    run(view, move |session, path| {
        session.cancel(path, &operation_id)
    })
    .await
}

#[tauri::command]
pub(super) async fn leave_maintenance(view: tauri::Webview) -> Result<(), Error> {
    let app = view.app_handle().clone();
    run(view, |session, path| session.leave(path)).await?;
    launch(&app, false)
}

#[cfg(test)]
mod tests {
    use super::{Error, Host};
    #[test]
    fn a_new_page_cannot_resume_a_dispatched_operation() {
        let host = Host::default();
        let (before, work) = host.take().unwrap();
        host.reset();
        assert_eq!(host.restore(&before, work), Err(Error::Uncertain));
        let (after, work) = host.take().unwrap();
        host.restore(&after, work).unwrap();
    }
}
