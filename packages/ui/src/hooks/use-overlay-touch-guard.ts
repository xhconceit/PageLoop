import { type MouseEvent, type PointerEvent as ReactPointerEvent, useRef } from "react";

// 触屏浏览器可能把留白处的轻触吸附到相邻控件，甚至改写 click 的坐标。
// 在按下时核对原始落点，只拦截这一次触摸产生的激活事件。
export function useOverlayTouchGuard() {
  const missedTouch = useRef<number | null>(null);

  // 等 Radix 在捕获阶段标记内部触摸后再阻止默认行为，否则它会判成点按外部。
  function onPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (event.pointerType !== "touch" || !event.isPrimary) {
      return;
    }
    missedTouch.current = null;
    if (!(event.target instanceof Element)) {
      return;
    }
    const control = event.target.closest('button, a[href], summary, label, [role="option"]');
    if (!control || !event.currentTarget.contains(control)) {
      return;
    }
    const hit = control.ownerDocument.elementFromPoint(event.clientX, event.clientY);
    if (!control.contains(hit)) {
      // 避免合成鼠标事件将焦点移到确认按钮。
      event.preventDefault();
      missedTouch.current = event.pointerId;
    }
  }

  function onClickCapture(event: MouseEvent<HTMLElement>) {
    const click = event.nativeEvent;
    if (
      missedTouch.current !== null &&
      click instanceof PointerEvent &&
      click.pointerType === "touch" &&
      click.pointerId === missedTouch.current
    ) {
      missedTouch.current = null;
      event.preventDefault();
      event.stopPropagation();
    }
  }

  return { onPointerDown, onClickCapture };
}
