use std::cell::OnceCell;

use objc2::runtime::{AnyObject, Imp, Sel};
use objc2::{MainThreadMarker, ffi, sel};
use objc2_app_kit::{NSApplication, NSApplicationTerminateReply as Reply};
use tauri::{AppHandle, Manager};

use super::lifecycle::{CloseGuard, MAIN};

type Callback = extern "C-unwind" fn(&AnyObject, Sel, &NSApplication) -> Reply;

thread_local! {
    static APP: OnceCell<AppHandle> = const { OnceCell::new() };
}

// AppKit 从 Dock 或退出菜单直接终止进程时，Tauri 收不到窗口关闭请求。
// 先取消这次系统终止，再走与窗口按钮一致的等待保存、重试和确认流程。
extern "C-unwind" fn should_terminate(_: &AnyObject, _: Sel, _: &NSApplication) -> Reply {
    // 宿主状态不可用或 Rust 回调异常时，不能假定编辑已经保存。
    std::panic::catch_unwind(|| {
        match APP.try_with(|slot| slot.get().and_then(request_close)) {
            Ok(Some(reply)) => return reply,
            Ok(None) => log::error!("无法核实主窗口退出状态，已取消退出"),
            Err(_) => log::error!("无法访问主线程状态，已取消退出"),
        }
        Reply::TerminateCancel
    })
    .unwrap_or(Reply::TerminateCancel)
}

fn request_close(app: &AppHandle) -> Option<Reply> {
    if app.try_state::<CloseGuard>()?.allows_close() {
        return Some(Reply::TerminateNow);
    }
    if app.get_webview_window(MAIN)?.close().is_err() {
        log::error!("无法发起关窗保存，已取消退出");
    }
    Some(Reply::TerminateCancel)
}

pub(super) fn install(app: &AppHandle) -> Result<(), &'static str> {
    let mtm = MainThreadMarker::new().ok_or("退出保护必须在主线程安装")?;
    let application = NSApplication::sharedApplication(mtm);
    let delegate = application.delegate().ok_or("找不到系统应用代理")?;
    let object: &AnyObject = (*delegate).as_ref();
    let class = object.class();
    let selector = sel!(applicationShouldTerminate:);
    if class.instance_method(selector).is_some() {
        return Err("系统应用代理已处理退出，请核对保存流程");
    }
    // SAFETY: Imp 是 Objective-C 的通用函数指针。这里只擦除静态回调的签名，
    // 由 AppKit 按 applicationShouldTerminate: 的 C ABI 调用，参数仅在回调中借用。
    let callback = unsafe { std::mem::transmute::<Callback, Imp>(should_terminate) };
    // SAFETY: 在主线程为实际代理的类添加缺少的可选方法，不替换已有实现。
    // 类、编码和回调在进程期有效。macOS 64 位下 Q@:@ 对应 NSUInteger 返回值、
    // self、_cmd 和 NSApplication 参数，类型与 Callback 匹配。
    let installed = unsafe {
        ffi::class_addMethod(
            std::ptr::from_ref(class).cast_mut(),
            selector,
            callback,
            c"Q@:@".as_ptr(),
        )
    };
    if !installed.as_bool() {
        return Err("无法安装桌面退出保护");
    }
    APP.try_with(|slot| slot.set(app.clone()).map_err(|_| "退出保护重复初始化"))
        .map_err(|_| "无法访问退出保护的主线程状态")?
}
