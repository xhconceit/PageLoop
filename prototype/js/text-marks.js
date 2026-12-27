// DOCX 段内换行也是原文中的一个 UTF-16 单元。只有段落数组的边界才改变段号。
// 桌面备份还保留段间空行，行号差里已经包含的段内换行不能再算一次。
export function rangeFromOffsets(paragraphs, start, end, lines) {
  let offset = 0;
  let startParagraph;
  let startOffset;
  for (const [i, paragraph] of paragraphs.entries()) {
    const after = offset + paragraph.length;
    if (startParagraph === undefined && start <= after) {
      startParagraph = i;
      startOffset = Math.max(0, start - offset);
    }
    if (end <= after) {
      return { startParagraph, startOffset, endParagraph: i, endOffset: Math.max(0, end - offset) };
    }
    offset = after + 1;
    if (lines && i + 1 < lines.length) {
      offset += Math.max(0, lines[i + 1] - lines[i] - paragraph.split("\n").length);
    }
  }
  return null;
}

export function quoteFromRange(
  paragraphs,
  { startParagraph, startOffset, endParagraph, endOffset },
) {
  const parts = paragraphs.slice(startParagraph, endParagraph + 1);
  parts[parts.length - 1] = parts.at(-1).slice(0, endOffset);
  parts[0] = parts[0].slice(startOffset);
  return parts.join("\n");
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
  return rangeFromOffsets(paragraphs, start, start + quote.length);
}

function span(range, id) {
  return {
    id,
    start: [range.startParagraph, range.startOffset],
    end: [range.endParagraph, range.endOffset],
  };
}

function compare(a, b) {
  return a[0] - b[0] || a[1] - b[1];
}

function merge(spans) {
  const merged = [];
  for (const item of spans.sort((a, b) => compare(a.start, b.start))) {
    const last = merged.at(-1);
    if (!last || compare(item.start, last.end) > 0) {
      merged.push(item);
    } else {
      last.id ??= item.id;
      if (compare(item.end, last.end) > 0) {
        last.end = item.end;
      }
    }
  }
  return merged;
}

// 先合并旧记录中的相邻和重叠区间，让工具栏和落盘时使用同一判定。
export function markSelection(material, sectionIndex, style, range) {
  const { paragraphs } = material.sections[sectionIndex];
  const other = [];
  const spans = [];
  for (const mark of material.highlights) {
    if (mark.sectionIndex === sectionIndex && mark.style === style) {
      const location = mark.range ?? uniqueRange(paragraphs, mark.quote);
      if (location) {
        spans.push(span(location, mark.id));
        continue;
      }
    }
    other.push(mark);
  }
  const selected = span(range);
  const merged = merge(spans);
  const active = merged.find(
    (item) => compare(item.start, selected.start) <= 0 && compare(item.end, selected.end) >= 0,
  );

  function toggle() {
    if (!active) {
      merged.push(selected);
    } else {
      merged.splice(merged.indexOf(active), 1);
      if (compare(active.start, selected.start) < 0) {
        merged.push({ ...active, end: selected.start });
        active.id = undefined;
      }
      if (compare(active.end, selected.end) > 0) {
        merged.push({ ...active, start: selected.end });
      }
    }
    const highlights = [...other];
    for (const { id, start, end } of merge(merged)) {
      const [startParagraph, startOffset] = start;
      const [endParagraph, endOffset] = end;
      const location = { startParagraph, startOffset, endParagraph, endOffset };
      const quote = quoteFromRange(paragraphs, location);
      if (quote.trim()) {
        highlights.push({
          id: id ?? `hl-${crypto.randomUUID()}`,
          sectionIndex,
          style,
          range: location,
          quote,
        });
      }
    }
    return highlights;
  }
  return { active: Boolean(active), toggle };
}
