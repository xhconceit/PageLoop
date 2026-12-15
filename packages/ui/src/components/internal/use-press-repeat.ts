import { type MouseEvent, type PointerEvent, useLayoutEffect, useRef } from "react";

const holdDelay = 450;
const repeatInterval = 160;
type ButtonPointer = PointerEvent<HTMLButtonElement>;

export function usePressRepeat(enabled: boolean, activate: () => void) {
  const press = useRef<{ id: number; release: () => void; cancel: () => void } | null>(null);
  const suppressClick = useRef(false);
  const latest = useRef(activate);

  // 连翻始终以调用方最新确认的页码为准，翻页时不重置长按计时。
  useLayoutEffect(() => {
    latest.current = activate;
  }, [activate]);

  useLayoutEffect(() => {
    if (enabled) {
      return () => press.current?.cancel();
    }
  }, [enabled]);

  function start(event: ButtonPointer) {
    if (!event.isPrimary || event.button !== 0 || event.defaultPrevented) {
      return;
    }
    press.current?.cancel();
    suppressClick.current = false;
    if (!enabled) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    let timer = window.setTimeout(repeat, holdDelay);

    function repeat() {
      suppressClick.current = true;
      // 先登记下一次，翻到边界或回调卸载按钮时就能同步清理。
      timer = window.setTimeout(repeat, repeatInterval);
      latest.current();
    }

    function release() {
      window.clearTimeout(timer);
      controller.abort();
      press.current = null;
    }

    function cancel() {
      suppressClick.current = true;
      release();
    }

    press.current = { id: event.pointerId, release, cancel };
    window.addEventListener("blur", cancel, { signal });
    document.addEventListener("visibilitychange", cancel, { signal });
  }

  function cancelPointer(event: ButtonPointer) {
    if (event.pointerId === press.current?.id) {
      press.current.cancel();
    }
  }

  function move(event: ButtonPointer) {
    if (event.pointerId !== press.current?.id) {
      return;
    }
    // 触屏的隐式指针捕获会让手指滑出后仍把事件发给按钮。
    const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
    const { clientX, clientY } = event;
    if (clientX < left || clientX >= right || clientY < top || clientY >= bottom) {
      cancelPointer(event);
    }
  }

  return {
    onPointerDown: start,
    onPointerUp(event: ButtonPointer) {
      if (event.pointerId === press.current?.id) {
        press.current.release();
      }
    },
    onBlur() {
      press.current?.cancel();
    },
    onPointerMove: move,
    onPointerLeave: cancelPointer,
    onPointerCancel: cancelPointer,
    onLostPointerCapture: cancelPointer,
    onContextMenu(event: MouseEvent<HTMLButtonElement>) {
      if (press.current) {
        event.preventDefault();
      }
    },
    onClick(event: MouseEvent<HTMLButtonElement>) {
      // 浏览器松手时还会合成 click。键盘和辅助技术触发的 click 仍应生效。
      if (event.detail !== 0 && suppressClick.current) {
        suppressClick.current = false;
        event.preventDefault();
        return;
      }
      activate();
    },
  };
}
