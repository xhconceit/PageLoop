//! WebKit 的 wheel 不带手指抬起和惯性阶段。仅补发主窗口的阶段变化，
//! 位移、阅读区域和翻页决策仍由网页处理。

use std::cell::Cell;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::ptr::NonNull;

use block2::RcBlock;
use objc2::MainThreadMarker;
use objc2::rc::Retained;
use objc2::runtime::AnyObject;
use objc2_app_kit::{NSEvent, NSEventMask, NSEventPhase as Phase};
use tauri::{AppHandle, Manager, RunEvent, WindowEvent};

use super::lifecycle::MAIN;

#[derive(Clone, Copy, Default, PartialEq)]
enum Scroll {
    #[default]
    Mouse,
    Touching,
    Released,
}

impl Scroll {
    fn advance(&mut self, phase: Phase, momentum: Phase) -> Option<&'static str> {
        if phase.contains(Phase::Began)
            || (phase.contains(Phase::Changed) && *self != Self::Touching)
        {
            *self = Self::Touching;
            Some("begin")
        } else if *self == Self::Touching && phase.contains(Phase::Cancelled) {
            *self = Self::Released;
            Some("cancel")
        } else if *self == Self::Touching && (phase.contains(Phase::Ended) || !momentum.is_empty())
        {
            *self = Self::Released;
            Some("end")
        } else if phase.is_empty() && momentum.is_empty() && *self != Self::Mouse {
            *self = Self::Mouse;
            Some("mouse")
        } else {
            None
        }
    }
}

struct Monitor(Retained<AnyObject>);

impl Drop for Monitor {
    fn drop(&mut self) {
        // SAFETY: 令牌由下方 AppKit 本地监听器返回，主线程事件循环独占，
        // 凭借 Retained 保持有效，且仅在这里移除一次。
        unsafe { NSEvent::removeMonitor(&self.0) };
    }
}

fn install(app: &AppHandle) -> Result<Monitor, &'static str> {
    let mtm = MainThreadMarker::new().ok_or("滚动监听必须在主线程安装")?;
    let view = app.get_webview_window(MAIN).ok_or("找不到主窗口")?;
    let main = view.ns_window().map_err(|_| "无法识别主窗口")?;
    let scroll = Cell::new(Scroll::default());
    let handler = RcBlock::new(move |pointer: NonNull<NSEvent>| {
        // 即使 WebView 已失效或 Rust 回调异常，也要把原事件交还 AppKit。
        if catch_unwind(AssertUnwindSafe(|| {
            // SAFETY: AppKit 在主线程传入对齐的、非空的 NSEvent 对象，
            // 仅在本次回调中借用，不转移所有权，也不保留该指针。
            let event = unsafe { pointer.as_ref() };
            let Some(window) = event.window(mtm) else {
                return;
            };
            if Retained::as_ptr(&window).cast() != main.cast_const() {
                return;
            }
            let mut next = scroll.get();
            if let Some(detail) = next.advance(event.phase(), event.momentumPhase()) {
                let script = format!("window.dispatchEvent(new CustomEvent('pageloop-scroll-phase',{{detail:'{detail}'}}))");
                if view.eval(script).is_ok() {
                    scroll.set(next);
                } else {
                    log::warn!("无法通知主窗口滚动阶段");
                }
            }
        }))
        .is_err()
        {
            scroll.set(Scroll::default());
        }
        pointer.as_ptr()
    });
    // SAFETY: block2 按 AppKit 的 NSEvent *(NSEvent *) Block ABI 创建处理器。
    // AppKit 在注册期间持有 Block 并只在主线程调用，返回值始终是原事件，
    // 无论通知结果如何，均不拦截或更改事件。
    unsafe {
        NSEvent::addLocalMonitorForEventsMatchingMask_handler(NSEventMask::ScrollWheel, &handler)
    }
    .map(Monitor)
    .ok_or("无法安装滚动监听")
}

// 由主线程事件循环持有令牌，关闭请求仍由退出保护处理，窗口实际销毁后才移除。
pub(super) fn listener() -> impl FnMut(&AppHandle, RunEvent) {
    let mut monitor = None;
    move |app, event| match event {
        RunEvent::Ready if monitor.is_none() => match install(app) {
            Ok(token) => monitor = Some(token),
            Err(message) => log::warn!("{message}，继续使用网页滚动手势"),
        },
        RunEvent::WindowEvent {
            label,
            event: WindowEvent::Destroyed,
            ..
        } if label == MAIN => {
            monitor = None;
        }
        RunEvent::Exit => monitor = None,
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reports_one_pair_per_swipe_and_returns_to_mouse_only_once() {
        let mut scroll = Scroll::default();
        assert_eq!(scroll.advance(Phase::None, Phase::None), None);
        assert_eq!(scroll.advance(Phase::MayBegin, Phase::None), None);
        assert_eq!(scroll.advance(Phase::Began, Phase::None), Some("begin"));
        assert_eq!(scroll.advance(Phase::Changed, Phase::None), None);
        assert_eq!(scroll.advance(Phase::Stationary, Phase::None), None);
        assert_eq!(scroll.advance(Phase::Ended, Phase::None), Some("end"));
        assert_eq!(scroll.advance(Phase::None, Phase::Began), None);
        assert_eq!(scroll.advance(Phase::None, Phase::Changed), None);
        assert_eq!(scroll.advance(Phase::None, Phase::Ended), None);
        assert_eq!(scroll.advance(Phase::None, Phase::None), Some("mouse"));
        assert_eq!(scroll.advance(Phase::None, Phase::None), None);
    }

    #[test]
    fn handles_missing_boundaries_and_interrupted_gestures() {
        let mut scroll = Scroll::default();
        assert_eq!(scroll.advance(Phase::Changed, Phase::None), Some("begin"));
        assert_eq!(scroll.advance(Phase::None, Phase::Began), Some("end"));
        assert_eq!(scroll.advance(Phase::Ended, Phase::None), None);
        assert_eq!(scroll.advance(Phase::Began, Phase::None), Some("begin"));
        assert_eq!(scroll.advance(Phase::Began, Phase::None), Some("begin"));
        assert_eq!(
            scroll.advance(Phase::Cancelled, Phase::None),
            Some("cancel")
        );
        assert_eq!(scroll.advance(Phase::None, Phase::Changed), None);
    }
}
