import { type ReadingPosition, scrollUnits } from "../../data/state/material";

export type ScrollPosition = {
  top: number;
  resume?: ReadingPosition | undefined;
};

// Safari 回弹期间可能临时越界。记录相对进度，避免窗口或字号变化后沿用旧像素。
function fraction(value: number, extent: number) {
  return extent > 0 ? Math.round(Math.min(1, Math.max(0, value / extent)) * scrollUnits) : 0;
}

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
export function retainScrollPosition(
  element: HTMLElement | null,
  position: ScrollPosition = { top: 0 },
  passage: HTMLElement | null = null,
  onScroll?: (offset: ReadingPosition) => void,
) {
  if (!element) {
    return;
  }
  position.top = element.scrollTop;
  let applied = position.top;
  let appliedLeft = element.scrollLeft;
  let anchor: ReturnType<typeof readingAnchor>;
  const remember = () => {
    // 动画的每一帧都可能触发上一次恢复位置产生的滚动事件。
    if (element.scrollTop === applied && element.scrollLeft === appliedLeft) {
      return;
    }
    const limit = element.scrollHeight - element.clientHeight;
    position.resume = undefined;
    onScroll?.({
      top: fraction(element.scrollTop, limit),
      left: fraction(element.scrollLeft, element.scrollWidth - element.clientWidth),
    });
    if (element.scrollTop < limit - 1 || applied <= limit) {
      position.top = element.scrollTop;
      anchor = passage && position.top ? readingAnchor(element, passage) : undefined;
    }
    applied = element.scrollTop;
    appliedLeft = element.scrollLeft;
  };
  const align = () => {
    const line = anchor?.range.getClientRects()[0];
    if (position.resume) {
      const { top, left } = position.resume;
      // WebKit 对小数像素会向下截断，先取整以免每次续读向前偏移一像素。
      element.scrollTop = Math.round(
        (top / scrollUnits) * (element.scrollHeight - element.clientHeight),
      );
      element.scrollLeft = Math.round(
        (left / scrollUnits) * (element.scrollWidth - element.clientWidth),
      );
      position.top = element.scrollTop;
    } else if (position.top && anchor && line) {
      const bounds = element.getBoundingClientRect();
      element.scrollTop += line.top - bounds.top - bounds.height * anchor.offset;
    } else {
      element.scrollTop = position.top;
    }
    applied = element.scrollTop;
    appliedLeft = element.scrollLeft;
  };
  const resize = new ResizeObserver(align);
  if (position.resume) {
    // 原版 PDF 和插图在挂载后才取得高度。用户滚动或主动定位即停止续读校正。
    const article = element.querySelector("article");
    if (article) {
      resize.observe(article);
    }
    align();
  }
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
