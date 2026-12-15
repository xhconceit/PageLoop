//! 原生文件与目录选择只发生在主窗口。页面只得到一次性操作编号，不能指定磁盘路径。
#![forbid(unsafe_code)]

use once_cell::sync::OnceCell;
use tauri::Manager;

use crate::{
    lifecycle::{CloseGuard, require_main},
    storage::{
        Storage,
        publication::{Backups, Choice, Error, Receipt},
        restore::Preview,
    },
};

async fn execute<T: Send + 'static>(
    view: tauri::Webview,
    work: impl FnOnce(&Backups, &Storage) -> Result<T, Error> + Send + 'static,
) -> Result<T, Error> {
    require_main(view.label()).map_err(|_| Error::Permission)?;
    let app = view.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<CloseGuard>()
            .require_editing()
            .map_err(|_| Error::Permission)?;
        let slot = app
            .try_state::<OnceCell<Storage>>()
            .ok_or(Error::Permission)?;
        let storage = slot.get().ok_or(Error::Permission)?;
        storage.require_backup_ready()?;
        work(&app.state::<Backups>(), storage)
    })
    .await
    .map_err(|_| Error::Uncertain)?
}

#[tauri::command]
pub(super) async fn choose_backup(view: tauri::Webview) -> Result<Option<Choice>, Error> {
    execute(view, |jobs, storage| {
        jobs.choose(storage, || {
            rfd::FileDialog::new()
                .set_title("选择保存 PageLoop 明文备份的文件夹")
                .pick_folder()
        })
    })
    .await
}

#[tauri::command]
pub(super) async fn prepare_backup(
    view: tauri::Webview,
    operation_id: String,
    generation: String,
    revision: i64,
) -> Result<Receipt, Error> {
    execute(view, move |jobs, storage| {
        jobs.prepare(storage, &operation_id, &generation, revision)
    })
    .await
}

#[tauri::command]
pub(super) async fn load_backup(
    view: tauri::Webview,
    operation_id: String,
) -> Result<serde_json::Value, Error> {
    execute(view, move |jobs, _| jobs.library(&operation_id)).await
}

#[tauri::command]
pub(super) async fn read_backup_asset(
    view: tauri::Webview,
    operation_id: String,
    digest: String,
) -> Result<String, Error> {
    execute(view, move |jobs, _| jobs.asset(&operation_id, &digest)).await
}

#[tauri::command]
pub(super) async fn publish_backup(
    view: tauri::Webview,
    operation_id: String,
) -> Result<Receipt, Error> {
    execute(view, move |jobs, storage| {
        jobs.publish(storage, &operation_id)
    })
    .await
}

#[tauri::command]
pub(super) async fn acknowledge_backup(
    view: tauri::Webview,
    backup_id: String,
    sha256: String,
) -> Result<(), Error> {
    execute(view, move |jobs, storage| {
        jobs.acknowledge(storage, &backup_id, &sha256)
    })
    .await
}

#[tauri::command]
pub(super) async fn cancel_backup(view: tauri::Webview, operation_id: String) -> Result<(), Error> {
    execute(view, move |jobs, _| jobs.cancel(&operation_id)).await
}

#[tauri::command]
pub(super) async fn choose_restore(view: tauri::Webview) -> Result<Option<String>, Error> {
    execute(view, |jobs, storage| {
        jobs.choose_restore(storage, || {
            rfd::FileDialog::new()
                .set_title("选择要预检的 PageLoop 备份")
                .add_filter("PageLoop 备份", &["zip"])
                .pick_file()
        })
    })
    .await
}

#[tauri::command]
pub(super) async fn prepare_restore(
    view: tauri::Webview,
    operation_id: String,
) -> Result<Preview, Error> {
    execute(view, move |jobs, storage| {
        jobs.prepare_restore(storage, &operation_id)
    })
    .await
}

#[tauri::command]
pub(super) async fn load_restore(
    view: tauri::Webview,
    operation_id: String,
) -> Result<serde_json::Value, Error> {
    execute(view, move |jobs, _| jobs.load_restore(&operation_id)).await
}

#[tauri::command]
pub(super) async fn read_restore_asset(
    view: tauri::Webview,
    operation_id: String,
    digest: String,
) -> Result<String, Error> {
    execute(view, move |jobs, _| {
        jobs.read_restore_asset(&operation_id, &digest)
    })
    .await
}

#[tauri::command]
pub(super) async fn finish_restore(
    view: tauri::Webview,
    operation_id: String,
    sha256: String,
) -> Result<Preview, Error> {
    execute(view, move |jobs, storage| {
        jobs.finish_restore(storage, &operation_id, &sha256)
    })
    .await
}

#[tauri::command]
pub(super) async fn cancel_restore(
    view: tauri::Webview,
    operation_id: String,
) -> Result<(), Error> {
    execute(view, move |jobs, _| jobs.cancel_restore(&operation_id)).await
}
