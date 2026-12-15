#![forbid(unsafe_code)]

fn main() -> Result<(), &'static str> {
    tauri_build::try_build(tauri_build::Attributes::default())
        .map_err(|_| "桌面构建准备失败，请检查 Tauri 配置、权限声明和资源文件。")
}
