import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import { observeVisibility } from "../../../shared/hooks/observe-visibility";

type CloseRequest = { read: (() => void) | undefined };
type DrawerState = "closed" | "requested" | "open" | "retry" | CloseRequest;

export function useStudyDrawer(
  initialRequest: boolean,
  railButton?: RefObject<HTMLButtonElement | null>,
) {
  const [state, setState] = useState<DrawerState>(initialRequest ? "requested" : "closed");
  const bar = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const pending = useRef<CloseRequest | null>(null);

  // 弹窗会延迟交还焦点。抽屉被重新打开或整个工作区被卸载时，旧回调必须立即失效。
  const closing = typeof state === "object" ? state : null;
  useLayoutEffect(() => {
    pending.current = closing;
    return () => {
      pending.current = null;
    };
  }, [closing]);

  // 仅在直达或打开抽屉期间关注实际入口。工具栏隐藏时解除模态，之后重新出现也不重开。
  const open = state === "open" || state === "retry";
  // 窗口拉宽时抽屉直接卸载。普通关闭先进入退场状态，由 finishClose 恢复焦点。
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    if (wasOpen.current && state === "closed") {
      railButton?.current?.focus({ preventScroll: true });
    }
    wasOpen.current = open;
  }, [open, railButton, state]);

  const watchBar = state === "requested" || open;
  useLayoutEffect(() => {
    const toolbar = bar.current;
    if (!watchBar || !toolbar) {
      return;
    }
    return observeVisibility(toolbar, (visible) => {
      if (!visible) {
        opener.current = null;
        setState("closed");
      } else {
        setState((current) => (current === "requested" ? "open" : current));
      }
    });
  }, [watchBar]);

  return {
    bar,
    open,
    focusPrompt: state === "retry",
    active: open || closing !== null,
    openForRetry() {
      // 从正文返回时工具栏已挂载。只在窄屏新开抽屉，焦点由弹窗打开事件接管。
      if (state !== "closed" || !bar.current?.getClientRects().length) {
        return false;
      }
      setState("retry");
      return true;
    },
    openFrom(button: HTMLButtonElement) {
      opener.current = button;
      setState("open");
    },
    close(read?: () => void) {
      setState({ read });
    },
    finishClose(fallback?: HTMLButtonElement | null) {
      if (!closing || pending.current !== closing) {
        return;
      }
      pending.current = null;
      setState("closed");
      // 等抽屉解除焦点限制，再定位正文或返回打开它的按钮。
      if (closing.read) {
        closing.read();
      } else if (!bar.current?.getClientRects().length) {
        // 退场动画期间也可能切到双栏，原按钮虽未卸载，却已无法聚焦。
        railButton?.current?.focus({ preventScroll: true });
      } else {
        const button = opener.current?.isConnected ? opener.current : fallback;
        button?.focus({ preventScroll: true });
      }
      opener.current = null;
    },
  };
}
