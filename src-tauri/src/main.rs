#![forbid(unsafe_code)]
// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() -> Result<(), &'static str> {
    app_lib::run().map_err(|_| "无法启动 PageLoop，请检查应用安装和系统权限。")
}
