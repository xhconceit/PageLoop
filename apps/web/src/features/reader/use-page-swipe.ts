import { type RefObject, useLayoutEffect } from "react";
import type { PdfMode } from "./use-pdf-display";

type Options = {
  mode: PdfMode | undefined;
  size: string;
  editingNote: boolean;
  index: number;
  total: number;
  selectSection: (index: number) => void;
};

// 鼠标从字上起拖要保留原生选区。段末空白和行间空白仍可用来翻页。
function startsOnText(target: Element, event: PointerEvent) {
  const line = target.closest("p, h1, span, mark, u");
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

function canStart(scroll: HTMLElement, event: PointerEvent) {
  const target = event.target;
  return (
    event.isPrimary &&
    event.button === 0 &&
    !event.defaultPrevented &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.shiftKey &&
    !event.metaKey &&
    target instanceof Element &&
    !target.closest("button, a, input, textarea, select, fieldset, [contenteditable]") &&
    !scroll.querySelector("[data-pdf-selecting]") &&
    scroll.scrollWidth <= scroll.clientWidth + 1 &&
    document.getSelection()?.isCollapsed !== false &&
    !startsOnText(target, event)
  );
}

function trackSwipe(scroll: HTMLElement, start: PointerEvent, turn: (step: number) => void) {
  const { clientX, clientY, pointerId } = start;
  const controller = new AbortController();
  const options = { signal: controller.signal, capture: true };
  const cancel = () => controller.abort();
  if (start.pointerType !== "touch") {
    // 从空白处拖过文字时不要创建选区。
    scroll.addEventListener("selectstart", (event) => event.preventDefault(), options);
  }
  function move(event: PointerEvent) {
    const dy = Math.abs(event.clientY - clientY);
    if (event.pointerId === pointerId && dy >= 12 && dy >= Math.abs(event.clientX - clientX)) {
      cancel();
    }
  }
  function finish(event: PointerEvent) {
    cancel();
    const dx = event.clientX - clientX;
    const dy = event.clientY - clientY;
    if (
      event.pointerId === pointerId &&
      Math.abs(dx) >= 56 &&
      Math.abs(dx) > Math.abs(dy) * 1.5 &&
      document.getSelection()?.isCollapsed !== false
    ) {
      turn(dx < 0 ? 1 : -1);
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
  { mode, size, editingNote, index, total, selectSection }: Options,
) {
  // 放大原页时保留横向平移。切换原页和重排会替换整个滚动容器。
  const zoomed = mode === "original" && Number.parseInt(size, 10) > 100;
  const surface = zoomed || editingNote || total < 2 ? null : (mode ?? "text");
  useLayoutEffect(() => {
    const scroll = ref.current;
    if (!scroll || !surface) {
      return;
    }
    let cancel: (() => void) | undefined;
    function turn(step: number) {
      const next = index + step;
      if (next >= 0 && next < total) {
        selectSection(next);
      }
    }
    const start = (event: PointerEvent) => {
      if (canStart(scroll, event)) {
        cancel = trackSwipe(scroll, event, turn);
      }
    };
    scroll.addEventListener("pointerdown", start);
    return () => {
      cancel?.();
      scroll.removeEventListener("pointerdown", start);
    };
  }, [ref, surface, index, total, selectSection]);
  return surface !== null;
}
