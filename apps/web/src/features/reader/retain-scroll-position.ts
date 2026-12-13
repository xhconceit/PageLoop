// 分栏加宽后文字可能只剩一屏。浏览器会截短滚动距离，收窄时仍需找回原位置。
export function retainScrollPosition(element: HTMLElement | null, position = { top: 0 }) {
  if (!element) {
    return;
  }
  position.top = element.scrollTop;
  let applied = position.top;
  const remember = () => {
    // 动画的每一帧都可能触发上一次恢复位置产生的滚动事件。
    if (element.scrollTop === applied) {
      return;
    }
    const limit = element.scrollHeight - element.clientHeight;
    if (element.scrollTop < limit - 1 || position.top <= limit) {
      position.top = element.scrollTop;
    }
    applied = element.scrollTop;
  };
  const resize = new ResizeObserver(() => {
    element.scrollTop = position.top;
    applied = element.scrollTop;
  });
  resize.observe(element);
  element.addEventListener("scroll", remember);
  return () => {
    resize.disconnect();
    element.removeEventListener("scroll", remember);
  };
}
