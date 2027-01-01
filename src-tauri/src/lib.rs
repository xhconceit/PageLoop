mod lifecycle;
#[cfg(target_os = "macos")]
mod macos_exit;
#[cfg(target_os = "macos")]
mod macos_scroll;
mod storage;
#[cfg(test)]
mod tests;
#[cfg(windows)]
mod windows_files;

use std::path::PathBuf;

use once_cell::sync::OnceCell;
use tauri::{AppHandle, Manager, WindowEvent};

use lifecycle::{CloseGuard, MAIN, require_main};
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
    let library = with_storage(view.app_handle().clone(), Storage::load_library).await?;
    view.state::<CloseGuard>().loaded()?;
    Ok(library)
}

#[tauri::command]
async fn read_asset(
    view: tauri::Webview,
    digest: String,
    generation: String,
) -> Result<tauri::ipc::Response, String> {
    require_main(view.label())?;
    with_storage(view.app_handle().clone(), move |storage| {
        storage.read_asset(&digest, &generation)
    })
    .await
    .map(tauri::ipc::Response::new)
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
fn storage_ready(view: tauri::Webview) -> Result<(), String> {
    require_main(view.label())?;
    view.state::<CloseGuard>().ready()
}

#[tauri::command]
fn finish_reload(view: tauri::Webview, guard: tauri::State<'_, CloseGuard>) -> Result<(), String> {
    require_main(view.label())?;
    guard.reload(|| view.reload())
}

#[tauri::command]
fn finish_close(app: AppHandle, view: tauri::Webview) -> Result<(), String> {
    require_main(view.label())?;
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
    let builder = tauri::Builder::default()
        .runtime(tauri_runtime_wry::Wry::default())
        .manage(CloseGuard::default())
        .invoke_handler(tauri::generate_handler![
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
            if view.label() == MAIN && view.state::<CloseGuard>().reset().is_err() {
                log::error!("主窗口进程已结束，无法重置退出保护");
            }
        })
        .on_page_load(|view, payload| {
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
            // 当前 Tauri 会在 setup 返回 Err 时 panic。退出保护失败时显示加载错误，
            // 不注册资料库，避免用户开始编辑后无法在系统退出前完成保存。
            #[cfg(target_os = "macos")]
            if let Err(message) = macos_exit::install(app.handle()) {
                log::error!("退出保护安装失败，已阻止打开资料库。{message}");
                return Ok(());
            }
            if !app.manage(OnceCell::<Storage>::new()) {
                log::error!("资料库已初始化，保留原有连接");
            }
            Ok(())
        });

    let context = tauri::generate_context!();
    #[cfg(target_os = "macos")]
    {
        builder.build(context)?.run(macos_scroll::listener());
        Ok(())
    }
    #[cfg(not(target_os = "macos"))]
    builder.run(context)
}

#[cfg(mobile)]
#[tauri::mobile_entry_point]
fn run_mobile() {
    if run().is_err() {
        log::error!("无法启动 PageLoop");
    }
}
