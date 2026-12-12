mod storage;

use storage::Storage;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .runtime(tauri_runtime_wry::Wry::default())
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }

      // 获取应用本地数据目录
      let base_dir = app.path().app_local_data_dir()?;
      // 初始化 SQLite 数据库
      let storage = Storage::open(base_dir)?;
      // 注册应用共享状态
      app.manage(storage);
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
