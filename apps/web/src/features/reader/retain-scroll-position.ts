// 分栏和字号会改变换行。记住视口中间的文字及其相对高度，长段落内也能对齐。
function readingAnchor(scroll: HTMLElement, passage: Element) {
  const bounds = scroll.getBoundingClientRect();
  const x = bounds.left + bounds.width / 2;
  const y = bounds.top + bounds.height / 2;
  const caret = document.caretPositionFromPoint?.(x, y);
  // 保存摘录时笔记弹窗可能仍覆盖正文，输入框的字符偏移不能用于 DOM Range。
  if (caret && !(caret.offsetNode instanceof Text)) {
    return;
  }
  const range = caret ? document.createRange() : document.caretRangeFromPoint?.(x, y);
  if (caret && range) {
    range.setStart(caret.offsetNode, caret.offset);
    range.collapse(true);
  }
  if (!range || !passage.contains(range.startContainer)) {
    return;
  }
  const line = range.getClientRects()[0];
  if (!line) {
    return;
  }
  return { range, offset: (line.top - bounds.top) / bounds.height };
}

// 分栏加宽后文字可能只剩一屏。浏览器会截短滚动距离，收窄时仍需找回原位置。
export function retainScrollPosition(element: HTMLElement | null, position = { top: 0 }) {
  if (!element) {
    return;
  }
  position.top = element.scrollTop;
  let applied = position.top;
  const passage = element.querySelector(".study-text[data-size]");
  let anchor: ReturnType<typeof readingAnchor>;
  const remember = () => {
    // 动画的每一帧都可能触发上一次恢复位置产生的滚动事件。
    if (element.scrollTop === applied) {
      return;
    }
    const limit = element.scrollHeight - element.clientHeight;
    if (element.scrollTop < limit - 1 || applied <= limit) {
      position.top = element.scrollTop;
      anchor = passage && position.top ? readingAnchor(element, passage) : undefined;
    }
    applied = element.scrollTop;
  };
  const resize = new ResizeObserver(() => {
    const line = anchor?.range.getClientRects()[0];
    if (position.top && anchor && line) {
      const bounds = element.getBoundingClientRect();
      element.scrollTop += line.top - bounds.top - bounds.height * anchor.offset;
    } else {
      element.scrollTop = position.top;
    }
    applied = element.scrollTop;
  });
  resize.observe(element);
  const overflowAnchor = element.style.overflowAnchor;
  // 高亮与下划线会拆分文本节点，使旧 Range 移到段首。
  const marks =
    passage &&
    new MutationObserver(() => {
      anchor = readingAnchor(element, passage) ?? anchor;
    });
  if (passage && marks) {
    // 已按文字定位，避免浏览器同时按段落校正。
    element.style.overflowAnchor = "none";
    resize.observe(passage);
    marks.observe(passage, { childList: true, characterData: true, subtree: true });
  }
  element.addEventListener("scroll", remember);
  return () => {
    resize.disconnect();
    marks?.disconnect();
    if (passage) {
      element.style.overflowAnchor = overflowAnchor;
    }
    element.removeEventListener("scroll", remember);
  };
}
