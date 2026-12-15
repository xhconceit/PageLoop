import { useEffect, useLayoutEffect, useRef, useState } from "react";

type CloseRequest = { read: (() => void) | undefined };
type DrawerState = "closed" | "requested" | "open" | "retry" | CloseRequest;

export function useStudyDrawer(initialRequest: boolean) {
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
  const watchBar = state === "requested" || open;
  useEffect(() => {
    const toolbar = bar.current;
    if (!watchBar || !toolbar) {
      return;
    }
    let active = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (!active) {
        return;
      }
      if (!entry?.isIntersecting) {
        opener.current = null;
        setState("closed");
      } else {
        setState((current) => (current === "requested" ? "open" : current));
      }
    });
    observer.observe(toolbar);
    return () => {
      active = false;
      observer.disconnect();
    };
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
    finishClose() {
      if (!closing || pending.current !== closing) {
        return;
      }
      pending.current = null;
      setState("closed");
      // 等抽屉解除焦点限制，再定位正文或返回打开它的按钮。
      if (closing.read) {
        closing.read();
      } else {
        const button =
          opener.current ?? bar.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]');
        button?.focus({ preventScroll: true });
      }
      opener.current = null;
    },
  };
}
