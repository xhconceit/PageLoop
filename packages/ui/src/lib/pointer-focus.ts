import type { PointerEventHandler } from "react";

const pointerFocusAttribute = "data-pageloop-pointer-focus";

export const controlFocusStyles =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent data-pageloop-pointer-focus:focus-visible:outline-none";

// 点击已有键盘焦点的元素时，浏览器可能继续匹配 :focus-visible。
export function hidePointerFocus(element: HTMLElement) {
  if (!element.matches(":focus-visible") || element.hasAttribute(pointerFocusAttribute)) {
    return;
  }
  element.setAttribute(pointerFocusAttribute, "");

  function restore() {
    element.removeAttribute(pointerFocusAttribute);
    element.removeEventListener("keydown", restore, true);
    element.removeEventListener("blur", restore);
  }
  element.addEventListener("keydown", restore, true);
  element.addEventListener("blur", restore);
}

export function withPointerFocus<T extends HTMLElement>(
  onPointerDown?: PointerEventHandler<T>,
): PointerEventHandler<T> {
  return (event) => {
    if (event.button === 0) {
      hidePointerFocus(event.currentTarget);
    }
    onPointerDown?.(event);
  };
}
