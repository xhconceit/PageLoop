import type { TextRange } from "./text-marks";
import "./reading-source.css";

// 正文中的换行也占一个 UTF-16 偏移。只计文本节点，跨过标记和笔记图标。
function findTextRange(passage: Element, { start, end }: TextRange) {
  const nodes = document.createTreeWalker(passage, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let offset = 0;
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    const next = offset + (node.textContent?.length ?? 0);
    if (start >= offset && start < next) {
      range.setStart(node, start - offset);
    }
    if (end <= next) {
      range.setEnd(node, end - offset);
      return range;
    }
    offset = next;
  }
  return null;
}

export function locateSource(
  scroll: HTMLElement,
  position: { top: number },
  excerpt?: TextRange | null,
) {
  scroll.focus({ preventScroll: true });
  if (excerpt && scroll.querySelector("[data-pdf-loading]")) {
    // 翻到另一页后，等 PDF 的文字层或回退正文就绪，再按摘录的真实位置定位。
    let clear: (() => void) | undefined;
    const ready = new MutationObserver(() => {
      if (scroll.querySelector(".study-text")) {
        ready.disconnect();
        clear = locateSource(scroll, position, excerpt);
      }
    });
    ready.observe(scroll, { childList: true, subtree: true });
    return () => {
      ready.disconnect();
      clear?.();
    };
  }
  const passage = scroll.querySelector(".study-text");
  const range = excerpt && passage ? findTextRange(passage, excerpt) : null;
  if (!range) {
    position.top = 0;
    scroll.scrollLeft = 0;
    scroll.scrollTop = 0;
    return;
  }

  // 分栏恢复期间会重新折行，按摘录的实际位置更新阅读区和它记住的滚动距离。
  const align = () => {
    const rect = range.getBoundingClientRect();
    const viewport = scroll.getBoundingClientRect();
    const top = rect.top - viewport.top;
    if (rect.left < viewport.left || rect.right > viewport.right) {
      scroll.scrollLeft += rect.left - viewport.left - 24;
    }
    scroll.scrollTop += top - scroll.clientHeight * 0.35;
    position.top = scroll.scrollTop;
  };
  align();
  const resize = new ResizeObserver(align);
  resize.observe(scroll);
  if (passage) {
    resize.observe(passage);
  }

  // 临时强调不改变正文、已有标记或用户选区。
  const paragraph = range.startContainer.parentElement?.closest("p");
  if (typeof Highlight !== "undefined" && CSS.highlights) {
    CSS.highlights.set("note-source", new Highlight(range));
  } else {
    paragraph?.setAttribute("data-note-source", "");
  }
  const clear = () => {
    window.clearTimeout(timer);
    resize.disconnect();
    CSS.highlights?.delete("note-source");
    paragraph?.removeAttribute("data-note-source");
  };
  const timer = window.setTimeout(clear, 2500);
  return clear;
}
