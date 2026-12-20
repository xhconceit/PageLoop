mod app_identity;
mod backup_commands;
mod legacy_instances;
mod lifecycle;
#[cfg(target_os = "macos")]
mod macos_exit;
#[cfg(target_os = "macos")]
mod macos_scroll;
mod maintenance_commands;
mod storage;
#[cfg(test)]
mod tests;
#[cfg(windows)]
mod windows_files;

use std::path::PathBuf;

use once_cell::sync::OnceCell;
use tauri::{AppHandle, Manager, WindowEvent};

use lifecycle::{CloseGuard, MAIN, require_main};
use maintenance_commands::Host;
pub use storage::backup::{BackupError, BackupReader};
use storage::publication::Backups;
pub use storage::restore::RestoreTrial;
use storage::{Library, SaveRequest, Storage};

// 只有退出保护就绪后才会注册资料库。打开失败不写入 OnceCell，允许用户重试。
fn open_storage(
    slot: Option<&OnceCell<Storage>>,
    directory: impl FnOnce() -> tauri::Result<PathBuf>,
) -> Result<&Storage, String> {
    let slot = slot.ok_or("桌面退出保护未就绪，请重启应用后再打开资料库。")?;
    slot.get_or_try_init(|| {
        let directory = directory().map_err(|_| "无法访问应用数据目录，请检查权限。")?;
        Storage::managed(&directory)
    })
}

async fn with_storage<T, F>(app: AppHandle, work: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce(&Storage) -> Result<T, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(move || {
        let slot = app.try_state::<OnceCell<Storage>>();
        let storage = open_storage(slot.as_deref(), || app.path().app_local_data_dir())?;
        work(storage)
    })
    .await
    .map_err(|_| "本地存储任务中断，请重试。".to_string())?
}

#[tauri::command]
async fn load_library(view: tauri::Webview) -> Result<Library, String> {
    require_main(view.label())?;
    if view.state::<CloseGuard>().allows_close() {
        // 撤销中断的预检可能需要复核并清空临时文件，必须在阻塞线程上执行。
        let app = view.app_handle().clone();
        tauri::async_runtime::spawn_blocking(move || app.state::<Backups>().reset_session())
            .await
            .map_err(|_| "未能重置备份任务，请重新打开应用。")??;
    }
    let library = with_storage(view.app_handle().clone(), Storage::load_library).await?;
    view.state::<CloseGuard>().loaded()?;
    Ok(library)
}

#[tauri::command]
async fn read_asset(
    view: tauri::Webview,
    digest: String,
    generation: String,
) -> Result<String, String> {
    require_main(view.label())?;
    with_storage(view.app_handle().clone(), move |storage| {
        storage.read_asset(&digest, &generation)
    })
    .await
}

#[derive(serde::Serialize)]
struct SaveReceipt {
    generation: String,
    revision: i64,
}

#[tauri::command]
async fn save_library(view: tauri::Webview, request: SaveRequest) -> Result<SaveReceipt, String> {
    require_main(view.label())?;
    view.state::<CloseGuard>().require_editing()?;
    with_storage(view.app_handle().clone(), move |storage| {
        let revision = storage.save_library(&request)?;
        Ok(SaveReceipt {
            generation: request.generation,
            revision,
        })
    })
    .await
}

#[tauri::command]
fn storage_ready(
    view: tauri::Webview,
    guard: tauri::State<'_, CloseGuard>,
) -> Result<Option<storage::maintenance::Receipt>, String> {
    require_main(view.label())?;
    let slot = view
        .try_state::<OnceCell<Storage>>()
        .ok_or("资料库尚未就绪。")?;
    let storage = slot.get().ok_or("资料库尚未就绪。")?;
    guard.ready()?;
    Ok(storage.pending_recovery())
}

#[tauri::command]
fn finish_reload(view: tauri::Webview, guard: tauri::State<'_, CloseGuard>) -> Result<(), String> {
    require_main(view.label())?;
    view.state::<Backups>().require_idle()?;
    guard.reload(|| view.reload())
}

#[tauri::command]
fn finish_close(app: AppHandle, view: tauri::Webview) -> Result<(), String> {
    require_main(view.label())?;
    if app.try_state::<Host>().is_some() {
        return Err("维护窗口不接受普通编辑会话的退出命令。".into());
    }
    app.state::<Backups>().require_idle()?;
    app.state::<CloseGuard>().reset()?;
    app.exit(0);
    Ok(())
}

/// 启动 `PageLoop` 桌面宿主和主窗口。
///
/// # Errors
///
/// Tauri 构建应用或启动运行时失败时返回错误。
pub fn run() -> tauri::Result<()> {
    legacy_instances::register_desktop_host();
    let maintenance = std::env::args_os()
        .skip(1)
        .any(|arg| arg == maintenance_commands::FLAG);
    let builder = tauri::Builder::default()
        .runtime(tauri_runtime_wry::Wry::default())
        .manage(OnceCell::<std::process::Child>::new())
        .manage(CloseGuard::default())
        .manage(Backups::default())
        .invoke_handler(tauri::generate_handler![
            backup_commands::choose_backup,
            backup_commands::prepare_backup,
            backup_commands::load_backup,
            backup_commands::read_backup_asset,
            backup_commands::publish_backup,
            backup_commands::acknowledge_backup,
            backup_commands::cancel_backup,
            backup_commands::choose_restore,
            backup_commands::prepare_restore,
            backup_commands::load_restore,
            backup_commands::read_restore_asset,
            backup_commands::finish_restore,
            backup_commands::cancel_restore,
            maintenance_commands::enter_maintenance,
            maintenance_commands::acknowledge_recovery,
            maintenance_commands::maintenance_status,
            maintenance_commands::choose_recovery,
            maintenance_commands::choose_rollback,
            maintenance_commands::prepare_recovery,
            maintenance_commands::load_recovery,
            maintenance_commands::read_recovery_asset,
            maintenance_commands::finish_recovery,
            maintenance_commands::commit_recovery,
            maintenance_commands::recovery_result,
            maintenance_commands::cancel_recovery,
            maintenance_commands::leave_maintenance,
            load_library,
            read_asset,
            save_library,
            storage_ready,
            finish_reload,
            finish_close
        ])
        // WebKit 不保证触发 beforeunload。在导航开始前先取消刷新，等前端确认写完才重新加载。
        .plugin(
            tauri::plugin::Builder::<_>::new("save-before-reload")
                .initialization_script(if maintenance {
                    "Object.defineProperty(window,'__PAGELOOP_MAINTENANCE__',{ value:true });"
                } else {
                    ""
                })
                .on_navigation(|view, url| {
                    if view.label() != MAIN {
                        return true;
                    }
                    // 这两种协议也能替换整个主文档，不能绕过保存流程。
                    if matches!(url.scheme(), "blob" | "data") {
                        return false;
                    }
                    if view.state::<CloseGuard>().allows_navigation() {
                        return true;
                    }
                    if view
                        .eval("window.dispatchEvent(new Event('pageloop-reload'))")
                        .is_err()
                    {
                        log::error!("未能通知界面保存学习记录，已取消刷新");
                    }
                    false
                })
                .build(),
        )
        .on_web_content_process_terminate(|view, _| {
            if let Some(host) = view.try_state::<Host>() {
                host.reset();
            }
            if view.label() == MAIN && view.state::<CloseGuard>().reset().is_err() {
                log::error!("主窗口进程已结束，无法重置退出保护");
            }
        })
        .on_page_load(|view, payload| {
            if view.label() == MAIN
                && payload.event() == tauri::webview::PageLoadEvent::Started
                && let Some(host) = view.try_state::<Host>()
            {
                host.reset();
            }
            if view.label() == MAIN
                && payload.event() == tauri::webview::PageLoadEvent::Started
                && view.state::<CloseGuard>().reset().is_err()
            {
                log::error!("主窗口已重新加载，无法重置退出保护");
            }
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event
                && window.label() == MAIN
                && !window.state::<CloseGuard>().allows_close()
            {
                api.prevent_close();
                let Some(view) = window.get_webview_window(MAIN) else {
                    log::error!("无法访问主窗口，已取消关闭以保留未保存内容");
                    return;
                };
                if view
                    .eval("window.dispatchEvent(new Event('pageloop-close'))")
                    .is_err()
                {
                    log::error!("未能通知界面保存学习记录，已取消关闭");
                }
            }
        })
        .setup(move |app| {
            if cfg!(debug_assertions)
                && app
                    .handle()
                    .plugin(
                        tauri_plugin_log::Builder::default()
                            .level(log::LevelFilter::Info)
                            .build(),
                    )
                    .is_err()
            {
                eprintln!("调试日志插件启动失败");
            }
            // 当前 Tauri 会在 setup 返回 Err 时 panic。退出保护失败时保留恢复页，
            // 不注册资料库，避免用户开始编辑后无法在系统退出前完成保存。
            #[cfg(target_os = "macos")]
            if let Err(message) = macos_exit::install(app.handle()) {
                log::error!("退出保护安装失败，已阻止打开资料库。{message}");
                return Ok(());
            }
            if maintenance {
                if !app.manage(Host::default()) {
                    log::error!("维护模式已初始化");
                }
            } else if !app.manage(OnceCell::<Storage>::new()) {
                log::error!("资料库已初始化，保留原有连接");
            }
            Ok(())
        });

    let context = tauri::generate_context!();
    #[cfg(target_os = "macos")]
    if !maintenance {
        builder.build(context)?.run(macos_scroll::listener());
        return Ok(());
    }
    builder.run(context)
}

#[cfg(mobile)]
#[tauri::mobile_entry_point]
fn run_mobile() {
    if run().is_err() {
        log::error!("无法启动 PageLoop");
    }
}
