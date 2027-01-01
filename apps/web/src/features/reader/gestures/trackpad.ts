import { type Page, startPageDrag } from "./page-drag";
import { isHorizontal } from "./swipe-guards";

// macOS 宿主只通知手指何时落下、抬起或取消。位移和命中目标仍取自阅读区的 wheel。
// 没有宿主通知的浏览器和普通滚轮继续走原来的滚动判断。
export function trackPad(host: HTMLElement, currentPage: () => Page, resetWheel: () => void) {
  let phase: "mouse" | "active" | "ended" = "mouse";
  let axis: "x" | "y" | undefined;
  let x = 0;
  let y = 0;
  let started = 0;
  let drag: ReturnType<typeof startPageDrag> | undefined;

  function cancel() {
    if (phase === "active") {
      phase = "ended";
      drag?.cancel();
    }
  }

  function onPhase(event: Event) {
    if (!(event instanceof CustomEvent)) {
      return;
    }
    switch (event.detail) {
      case "begin":
        cancel();
        resetWheel();
        phase = "active";
        started = event.timeStamp;
        drag = undefined;
        axis = undefined;
        x = 0;
        y = 0;
        break;
      case "end":
        if (phase === "active") {
          phase = "ended";
          drag?.release(event.timeStamp);
        }
        break;
      case "cancel":
        cancel();
        break;
      case "mouse":
        cancel();
        phase = "mouse";
        break;
    }
  }

  function move(event: WheelEvent) {
    const width = host.clientWidth || Infinity;
    x = Math.min(width, Math.max(-width, x + event.deltaX));
    y += event.deltaY;
    // 方向一旦确定，轻微的纵向抖动不再打断横滑，竖滑也不会误触翻页。
    if (!axis) {
      if (Math.abs(x) >= 6 && isHorizontal(x, y)) {
        axis = "x";
      } else if (Math.abs(y) >= 14) {
        axis = "y";
      }
    }
    if (axis === "x") {
      drag ??= startPageDrag(host, currentPage, started);
      drag.move(x, event.timeStamp);
    }
  }

  function wheel(event: WheelEvent, allowed: boolean) {
    if (phase === "mouse") {
      return false;
    }
    if (!allowed) {
      cancel();
      return true;
    }
    if (phase === "active" && axis !== "y") {
      move(event);
    }
    if (axis === "x" && event.cancelable) {
      event.preventDefault();
    }
    return true;
  }

  const controller = new AbortController();
  const options = { signal: controller.signal };
  window.addEventListener("pageloop-scroll-phase", onPhase, options);
  window.addEventListener("blur", cancel, options);
  window.addEventListener("pointerdown", cancel, options);
  window.addEventListener("keydown", cancel, options);
  document.addEventListener("visibilitychange", cancel, options);
  return {
    wheel,
    dispose() {
      controller.abort();
      drag?.cancel();
    },
  };
}
