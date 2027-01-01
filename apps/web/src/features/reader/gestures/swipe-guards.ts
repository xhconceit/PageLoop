export function isHorizontal(dx: number, dy: number) {
  return Math.abs(dx) > Math.abs(dy) * 1.5;
}

export function canTurn(scroll: HTMLElement, event: MouseEvent) {
  const target = event.target;
  return (
    !event.defaultPrevented &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.shiftKey &&
    !event.metaKey &&
    target instanceof Element &&
    !target.closest("button, a, input, textarea, select, fieldset, [contenteditable]") &&
    !scroll.querySelector("[data-pdf-selecting]") &&
    scroll.scrollWidth <= scroll.clientWidth + 1 &&
    document.getSelection()?.isCollapsed !== false
  );
}
