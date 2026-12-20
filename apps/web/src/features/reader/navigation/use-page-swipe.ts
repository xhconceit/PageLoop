import { type RefObject, useEffectEvent, useLayoutEffect } from "react";
import { usePageSlide } from "../pdf/use-page-slide";
import type { PageEffect, PdfMode } from "../pdf/use-pdf-display";
import { type Page, startPageDrag, turnDistance, turnPage } from "./page-drag";
import { trackPad } from "./trackpad";

type Options = {
  file?: Blob | undefined;
  mode: PdfMode | undefined;
  effect: PageEffect;
  size: string;
  editingNote: boolean;
  index: number;
  total: number;
  selectSection: (index: number) => void;
};

function isHorizontal(dx: number, dy: number) {
  return Math.abs(dx) > Math.abs(dy) * 1.5;
}

// 鼠标从字上起拖要保留原生选区。段末空白和行间空白仍可用来翻页。
function startsOnText(event: PointerEvent) {
  const target = event.target;
  const line = target instanceof Element && target.closest("p, h1, span, mark, u");
  if (!line || event.pointerType === "touch") {
    return false;
  }
  const range = document.createRange();
  range.selectNodeContents(line);
  return Array.from(range.getClientRects()).some(
    (rect) =>
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom,
  );
}

function canTurn(scroll: HTMLElement, event: MouseEvent) {
  const target = event.target;
  return (
    !event.defaultPrevented &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.shiftKey &&
    !event.metaKey &&
    target instanceof Element &&
    !target.closest("button, a, input, textarea, select, fieldset, [contenteditable]") &&
    !scroll.querySelector("[data-pdf-selecting]") &&
    scroll.scrollWidth <= scroll.clientWidth + 1 &&
    document.getSelection()?.isCollapsed !== false
  );
}

function wheelThreshold(mode: number) {
  if (mode === WheelEvent.DOM_DELTA_PAGE) {
    return 1;
  }
  return mode === WheelEvent.DOM_DELTA_LINE ? 3 : turnDistance;
}

function trackWheel(host: HTMLElement, scroll: HTMLElement, currentPage: () => Page) {
  let lastTime = -Infinity;
  let locked: { step: number; time: number; slowest: number } | undefined;
  let pageIndex = -1;
  let distance = 0;
  let idle: number | undefined;
  let frame = 0;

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
    window.clearTimeout(idle);
    window.cancelAnimationFrame(frame);
    follow(page, time);
  }

  const pad = trackPad(host, currentPage, () => {
    window.clearTimeout(idle);
    window.cancelAnimationFrame(frame);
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
        window.clearTimeout(idle);
        window.cancelAnimationFrame(frame);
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
    window.clearTimeout(idle);
    window.cancelAnimationFrame(frame);
    pad.dispose();
    host.removeEventListener("wheel", onWheel);
  };
}

function trackSwipe(
  host: HTMLElement,
  scroll: HTMLElement,
  start: PointerEvent,
  currentPage: () => Page,
) {
  const drag = startPageDrag(host, currentPage, start.timeStamp);
  const { clientX, clientY, pointerId } = start;
  const controller = new AbortController();
  const options = { signal: controller.signal, capture: true };
  const cancel = () => {
    controller.abort();
    drag.cancel();
  };
  if (start.pointerType !== "touch") {
    // 从空白处拖过文字时不要创建选区。
    host.addEventListener("selectstart", (event) => event.preventDefault(), options);
  }
  function move(event: PointerEvent) {
    if (event.pointerId !== pointerId) {
      return;
    }
    const dx = event.clientX - clientX;
    const dy = Math.abs(event.clientY - clientY);
    if (dy >= 12 && dy >= Math.abs(dx)) {
      cancel();
    } else if (isHorizontal(dx, dy) || Math.abs(dx) < 3) {
      drag.move(-dx, event.timeStamp);
    }
  }
  function finish(event: PointerEvent) {
    controller.abort();
    const dx = event.clientX - clientX;
    const dy = event.clientY - clientY;
    if (
      event.pointerId === pointerId &&
      Math.abs(dx) >= turnDistance &&
      isHorizontal(dx, dy) &&
      document.getSelection()?.isCollapsed !== false
    ) {
      drag.move(-dx, event.timeStamp);
      drag.release(event.timeStamp);
    } else {
      drag.cancel();
    }
  }
  window.addEventListener("pointermove", move, options);
  window.addEventListener("pointerup", finish, options);
  window.addEventListener("pointercancel", cancel, options);
  window.addEventListener("pointerdown", cancel, options);
  window.addEventListener("blur", cancel, { signal: controller.signal });
  window.addEventListener("contextmenu", cancel, options);
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape") {
        cancel();
      }
    },
    options,
  );
  document.addEventListener("visibilitychange", cancel, options);
  scroll.addEventListener("scroll", cancel, options);
  return cancel;
}

export function usePageSwipe(
  ref: RefObject<HTMLElement | null>,
  { mode, effect, size, editingNote, index, total, selectSection, file }: Options,
) {
  // 放大原页时保留横向平移。
  const zoom = mode === "original" ? Number.parseInt(size, 10) / 100 : "fit";
  const zoomed = zoom !== "fit" && zoom > 1;
  const surface = zoomed || editingNote || total < 2 ? null : (mode ?? "text");
  const { viewport, track, preview, arrivalRef, motion, prepareButton } = usePageSlide(
    editingNote || total < 2 ? undefined : file,
    index,
    total,
    zoom,
    effect,
  );
  // 翻页时保持同一个滚动目标和监听，指针停在原处也能继续翻页。
  const currentPage = useEffectEvent(() => ({
    index,
    total,
    selectSection,
    slide: motion.current,
  }));
  useLayoutEffect(() => {
    const scroll = ref.current;
    if (scroll && surface) {
      return trackWheel(viewport.current ?? scroll, scroll, () => currentPage());
    }
  }, [ref, surface, viewport]);

  useLayoutEffect(() => {
    const scroll = ref.current;
    if (!scroll || !surface) {
      return;
    }
    let cancel: (() => void) | undefined;
    const host = viewport.current ?? scroll;
    const start = (event: PointerEvent) => {
      if (event.isPrimary && event.button === 0 && canTurn(scroll, event) && !startsOnText(event)) {
        cancel = trackSwipe(host, scroll, event, () => currentPage());
      }
    };
    host.addEventListener("pointerdown", start);
    return () => {
      cancel?.();
      host.removeEventListener("pointerdown", start);
    };
  }, [ref, surface, viewport]);
  function onPageChange(page: number) {
    prepareButton(page - 1);
    selectSection(page - 1);
  }

  return { viewport, track, preview, arrivalRef, motion, onPageChange, enabled: surface !== null };
}
