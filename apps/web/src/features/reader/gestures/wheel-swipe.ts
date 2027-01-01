import { type Page, turnDistance, turnPage } from "./page-drag";
import { canTurn, isHorizontal } from "./swipe-guards";
import { trackPad } from "./trackpad";

function wheelThreshold(mode: number) {
  if (mode === WheelEvent.DOM_DELTA_PAGE) {
    return 1;
  }
  return mode === WheelEvent.DOM_DELTA_LINE ? 3 : turnDistance;
}

export function trackWheel(host: HTMLElement, scroll: HTMLElement, currentPage: () => Page) {
  let lastTime = -Infinity;
  let locked: { step: number; time: number; slowest: number } | undefined;
  let pageIndex = -1;
  let distance = 0;
  let idle: number | undefined;
  let frame = 0;

  function cancelFollow() {
    window.clearTimeout(idle);
    window.cancelAnimationFrame(frame);
  }

  function release(page: Page, time: number) {
    if (Math.abs(distance) >= 1) {
      const step = Math.sign(distance);
      locked = { step, time, slowest: Infinity };
      turnPage(page, step);
    } else {
      page.slide?.cancel();
    }
    distance = 0;
  }

  function inertia(delta: number, time: number) {
    const step = Math.sign(delta);
    if (locked?.step === step) {
      // 抬指时速度可能反弹，之后还有长达数秒的惯性。先等滚动衰减到微小位移，
      // 再以明显加速识别下一次同向滑动，不要求指针移动或惯性完全停止。
      const amount = Math.abs(delta);
      // WebKit 忙碌时会合并相邻两帧，位移翻倍仍可能是惯性。
      locked.slowest = Math.min(locked.slowest, amount);
      if (
        locked.slowest >= 0.08 ||
        time - locked.time < 100 ||
        amount < Math.max(0.125, 3 * locked.slowest)
      ) {
        return true;
      }
      locked = undefined;
    }
    return false;
  }

  function follow(page: Page, time: number) {
    const settling = page.slide?.expedite() ?? 0;
    const target = page.index + settling;
    if (target !== pageIndex) {
      return;
    }
    if (settling) {
      frame = window.requestAnimationFrame(() => follow(currentPage(), time));
      return;
    }
    const dx = -distance * turnDistance;
    page.slide?.move(dx);
    if (page.slide && Math.abs(dx) < Math.min(560, host.clientWidth * 0.7)) {
      // 触控板没有 pointerup。慢滑时跟手，停下后再决定滑入还是回弹。
      idle = window.setTimeout(() => {
        if (currentPage().slide === page.slide) {
          release(page, time);
        }
      }, 64);
    } else if (Math.abs(distance) >= 1) {
      release(page, time);
    }
  }

  function advance(page: Page, delta: number, time: number) {
    if (time - lastTime > 180) {
      locked = undefined;
      distance = 0;
    }
    lastTime = time;
    if (inertia(delta, time)) {
      return;
    }
    const target = page.index + (page.slide?.expedite() ?? 0);
    if (pageIndex !== target) {
      distance = 0;
      pageIndex = target;
    }
    distance += delta;
    cancelFollow();
    follow(page, time);
  }

  const pad = trackPad(host, currentPage, () => {
    cancelFollow();
    locked = undefined;
    distance = 0;
  });
  const onWheel = (event: WheelEvent) => {
    const allowed = !event.buttons && canTurn(scroll, event);
    if (pad.wheel(event, allowed)) {
      return;
    }
    const page = currentPage();
    const threshold = wheelThreshold(event.deltaMode);
    if (!isHorizontal(event.deltaX, event.deltaY) || !allowed) {
      if (distance) {
        cancelFollow();
        page.slide?.cancel();
        distance = 0;
      }
      return;
    }
    if (event.cancelable) {
      event.preventDefault();
    }
    advance(page, event.deltaX / threshold, event.timeStamp);
  };
  host.addEventListener("wheel", onWheel, { passive: false });
  return () => {
    cancelFollow();
    pad.dispose();
    host.removeEventListener("wheel", onWheel);
  };
}
