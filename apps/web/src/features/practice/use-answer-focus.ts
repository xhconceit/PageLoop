import { useLayoutEffect, useRef } from "react";

// 同一道题提交、重答或取消重答时才切换焦点。初次挂载和切题交给练习面板处理。
export function useAnswerFocus<Field extends HTMLElement, Feedback extends HTMLElement>(
  reviewing: boolean,
) {
  const input = useRef<Field>(null);
  const feedback = useRef<Feedback>(null);
  const previous = useRef(reviewing);

  useLayoutEffect(() => {
    if (previous.current === reviewing) {
      return;
    }
    previous.current = reviewing;
    const target = reviewing ? feedback.current : input.current;
    // 绘制前从反馈开头读起。重答时仅滚动到可编辑的输入位置。
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: reviewing ? "start" : "nearest" });
  }, [reviewing]);

  return { input, feedback };
}
