import type { HTMLAttributes } from "react";

const pointerFocusAttribute = "data-pageloop-pointer-focus";

export const controlFocusStyles =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent data-pageloop-pointer-focus:focus-visible:outline-none";

type FocusEvents<T> = Pick<HTMLAttributes<T>, "onPointerDown" | "onKeyDownCapture" | "onBlur">;

// 点击已有键盘焦点的元素时，浏览器可能继续匹配 :focus-visible。
// 用 React 事件恢复焦点环，卸载控件时不残留原生事件监听。
export function pointerFocusEvents<T extends HTMLElement>(props: FocusEvents<T>): FocusEvents<T> {
  return {
    onPointerDown(event) {
      if (event.button === 0 && event.currentTarget.matches(":focus-visible")) {
        event.currentTarget.setAttribute(pointerFocusAttribute, "");
      }
      props.onPointerDown?.(event);
    },
    onKeyDownCapture(event) {
      event.currentTarget.removeAttribute(pointerFocusAttribute);
      props.onKeyDownCapture?.(event);
    },
    onBlur(event) {
      event.currentTarget.removeAttribute(pointerFocusAttribute);
      props.onBlur?.(event);
    },
  };
}
