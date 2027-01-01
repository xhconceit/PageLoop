import { type Page, startPageDrag, turnDistance } from "./page-drag";
import { canTurn, isHorizontal } from "./swipe-guards";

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

function startSwipe(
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

export function trackPointer(host: HTMLElement, scroll: HTMLElement, currentPage: () => Page) {
  let cancel: (() => void) | undefined;
  function start(event: PointerEvent) {
    if (event.isPrimary && event.button === 0 && canTurn(scroll, event) && !startsOnText(event)) {
      cancel = startSwipe(host, scroll, event, currentPage);
    }
  }
  host.addEventListener("pointerdown", start);
  return () => {
    cancel?.();
    host.removeEventListener("pointerdown", start);
  };
}
