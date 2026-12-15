import type { FocusEvent } from "react";

// 响应式布局可能通过 display 或 visibility 隐藏焦点所在区域。用户主动移走焦点时不干预。
export function focusOnHide(
  { currentTarget, relatedTarget }: FocusEvent<HTMLElement>,
  fallback: HTMLElement | null | undefined,
) {
  if (relatedTarget || !fallback) {
    return;
  }
  if (
    !currentTarget.getClientRects().length ||
    getComputedStyle(currentTarget).visibility === "hidden"
  ) {
    fallback.focus({ preventScroll: true });
  }
}
