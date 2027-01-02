import { type NoteTarget, targetKey } from "../../../data/state/pdf-area";
import type { TextRange } from "../../../data/state/text-marks";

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
  passage: HTMLElement | null,
  excerpt?: NoteTarget,
) {
  const area =
    excerpt && "left" in excerpt
      ? scroll.querySelector(`[data-pdf-area="${targetKey(excerpt)}"]`)
      : null;
  const range = excerpt && "start" in excerpt && passage ? findTextRange(passage, excerpt) : null;
  const target = area ?? range;
  if (!target) {
    position.top = 0;
    scroll.scrollLeft = 0;
    scroll.scrollTop = 0;
    return;
  }

  // 分栏恢复期间会重新折行，按摘录的实际位置更新阅读区和它记住的滚动距离。
  const align = () => {
    const rect = target.getBoundingClientRect();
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
  const paragraph = area ?? range?.startContainer.parentElement?.closest("p");
  if (area?.parentElement) {
    resize.observe(area.parentElement);
  }
  if (range && typeof Highlight !== "undefined" && CSS.highlights) {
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
