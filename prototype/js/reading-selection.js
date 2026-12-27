// DOM Range 可跨越已有的 mark 节点。按段落文本计算 UTF-16 半开区间，与标签层级无关。
export function readSelection(article, range) {
  if (range.collapsed || !article.contains(range.commonAncestorContainer)) {
    return null;
  }
  const paragraphs = article.querySelectorAll(".reading-paragraph");
  let first;
  let last;
  const pieces = [];
  paragraphs.forEach((paragraph, index) => {
    if (!range.intersectsNode(paragraph)) {
      return;
    }
    const local = document.createRange();
    local.selectNodeContents(paragraph);
    let start = 0;
    let end = paragraph.textContent.length;
    if (paragraph.contains(range.startContainer)) {
      local.setEnd(range.startContainer, range.startOffset);
      start = local.toString().length;
    }
    if (paragraph.contains(range.endContainer)) {
      local.setEnd(range.endContainer, range.endOffset);
      end = local.toString().length;
    }
    const part = paragraph.textContent.slice(start, end);
    if (!part.trim()) {
      return;
    }
    first ??= { startParagraph: index, startOffset: start + part.length - part.trimStart().length };
    last = { endParagraph: index, endOffset: start + part.trimEnd().length };
    pieces.push(part);
  });
  const quote = pieces.join("\n").trim();
  return quote ? { quote, range: { ...first, ...last } } : null;
}

export function sameRange(a, b) {
  return (
    a &&
    b &&
    a.startParagraph === b.startParagraph &&
    a.startOffset === b.startOffset &&
    a.endParagraph === b.endParagraph &&
    a.endOffset === b.endOffset
  );
}

// 旧标注没有区间时仅接受可唯一定位的摘录，避免把重复短语全部标亮。
export function uniqueRange(paragraphs, quote) {
  if (!quote) {
    return null;
  }
  const text = paragraphs.join("\n");
  const start = text.indexOf(quote);
  if (start < 0 || text.indexOf(quote, start + 1) >= 0) {
    return null;
  }
  return rangeFromOffsets(text, start, start + quote.length);
}

// 题库摘录与教材可能使用不同的换行和空格。只在匹配时忽略空白，标亮原文仍用原始位置。
export function questionSource(paragraphs, quote) {
  const target = quote?.replace(/\s/g, "");
  if (!target) {
    return { notice: "本题未提供原文摘录。" };
  }
  const body = paragraphs.join("\n");
  const text = body.replace(/\s/g, "");
  const start = text.indexOf(target);
  if (start < 0) {
    return { notice: "未找到摘录。" };
  }
  if (text.indexOf(target, start + 1) >= 0) {
    return { notice: "摘录出现多次。" };
  }
  let first = 0;
  let index = 0;
  for (const match of body.matchAll(/\S/g)) {
    if (index === start) {
      first = match.index;
    }
    index += 1;
    if (index === start + target.length) {
      return { range: rangeFromOffsets(body, first, match.index + 1) };
    }
  }
  return { notice: "未找到摘录。" };
}

function rangeFromOffsets(text, start, end) {
  const before = text.slice(0, start).split("\n");
  const until = text.slice(0, end).split("\n");
  return {
    startParagraph: before.length - 1,
    startOffset: before.at(-1).length,
    endParagraph: until.length - 1,
    endOffset: until.at(-1).length,
  };
}

export function sectionMarks(material, sectionIndex) {
  const paragraphs = material.sections[sectionIndex].paragraphs;
  const marks = [];
  for (const mark of material.highlights) {
    if (mark.sectionIndex !== sectionIndex) {
      continue;
    }
    const range = mark.range ?? uniqueRange(paragraphs, mark.quote);
    if (range) {
      marks.push({ range, style: mark.style });
    }
  }
  return marks;
}

function paragraphMarks(text, index, marks) {
  const spans = [];
  for (const { range, style } of marks) {
    if (index < range.startParagraph || index > range.endParagraph) {
      continue;
    }
    const start = index === range.startParagraph ? range.startOffset : 0;
    const end = index === range.endParagraph ? range.endOffset : text.length;
    if (start < end) {
      spans.push({ start, end, style });
    }
  }
  return spans;
}

export function renderParagraph(text, index, marks) {
  const paragraph = document.createElement("p");
  paragraph.className = "reading-paragraph";
  const spans = paragraphMarks(text, index, marks);
  if (!spans.length) {
    paragraph.textContent = text;
    return paragraph;
  }
  const points = [
    ...new Set([0, text.length, ...spans.flatMap(({ start, end }) => [start, end])]),
  ].sort((a, b) => a - b);
  for (let i = 1; i < points.length; i++) {
    const start = points[i - 1];
    const end = points[i];
    const value = text.slice(start, end);
    const styles = new Set(
      spans.filter((item) => item.start <= start && item.end >= end).map((item) => item.style),
    );
    let content = document.createTextNode(value);
    for (const style of ["underline", "highlight"]) {
      if (!styles.has(style)) {
        continue;
      }
      const mark = document.createElement(style === "highlight" ? "mark" : "u");
      mark.className = style === "highlight" ? "text-mark" : "text-underline";
      mark.append(content);
      content = mark;
    }
    paragraph.append(content);
  }
  return paragraph;
}

// 直接找出正文中的两个文字节点，避免临时强调拆分原有标注或重新绘制整页。
function textBoundary(paragraph, offset, end) {
  const nodes = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    if (offset < node.length || (end && offset === node.length)) {
      return [node, offset];
    }
    offset -= node.length;
  }
  return null;
}

export function findExcerpt(article, position) {
  if (!position) {
    return null;
  }
  const lines = article.querySelectorAll(".reading-paragraph");
  const { startParagraph, endParagraph, startOffset, endOffset } = position;
  if (!lines[startParagraph] || !lines[endParagraph]) {
    return null;
  }
  const start = textBoundary(lines[startParagraph], startOffset, false);
  const end = textBoundary(lines[endParagraph], endOffset, true);
  if (!start || !end) {
    return null;
  }
  const range = document.createRange();
  range.setStart(...start);
  range.setEnd(...end);
  return range;
}

export function revealExcerpt(article, scroll, target) {
  const text = target instanceof Range;
  const paragraph = text ? target.startContainer.parentElement?.closest("p") : target;
  if (text && typeof Highlight !== "undefined" && CSS.highlights) {
    CSS.highlights.set("note-source", new Highlight(target));
  } else {
    paragraph?.setAttribute("data-note-source", "");
  }
  const align = () => {
    const rect = target.getBoundingClientRect();
    const bounds = scroll.getBoundingClientRect();
    if (rect.left < bounds.left || rect.right > bounds.right) {
      scroll.scrollLeft += rect.left - bounds.left - 24;
    }
    scroll.scrollTop += rect.top - bounds.top - scroll.clientHeight * 0.35;
  };
  align();
  const observer = new ResizeObserver(align);
  observer.observe(scroll);
  observer.observe(article);
  const clear = () => {
    window.clearTimeout(timer);
    observer.disconnect();
    CSS.highlights?.delete("note-source");
    paragraph?.removeAttribute("data-note-source");
  };
  const timer = window.setTimeout(clear, 2500);
  return clear;
}
