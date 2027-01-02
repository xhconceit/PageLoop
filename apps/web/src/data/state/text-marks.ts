// 与 DOM 文本选区一致，使用 UTF-16 偏移，包含起点、不含终点。
export type TextRange = { start: number; end: number };
export type MarkKind = "highlight" | "underline";
export type TextMarks = Record<MarkKind, TextRange[]>;

export const emptyMarks: TextMarks = { highlight: [], underline: [] };

export function isMarked(marks: TextMarks, kind: MarkKind, range: TextRange): boolean {
  return marks[kind].some(({ start, end }) => start <= range.start && end >= range.end);
}

function removeRange(ranges: TextRange[], range: TextRange) {
  const remaining: TextRange[] = [];
  for (const { start, end } of ranges) {
    if (start < range.start) {
      remaining.push({ start, end: Math.min(end, range.start) });
    }
    if (end > range.end) {
      remaining.push({ start: Math.max(start, range.end), end });
    }
  }
  return remaining;
}

function addRange(ranges: TextRange[], range: TextRange) {
  const merged: TextRange[] = [];
  for (const { start, end } of [...ranges, range].sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && start <= last.end) {
      last.end = Math.max(last.end, end);
    } else {
      merged.push({ start, end });
    }
  }
  return merged;
}

export function toggleMark(marks: TextMarks, kind: MarkKind, range: TextRange): TextMarks {
  const ranges = isMarked(marks, kind, range)
    ? removeRange(marks[kind], range)
    : addRange(marks[kind], range);
  return { ...marks, [kind]: ranges };
}

function boundaries(ranges: TextRange[]) {
  return new Set(ranges.flatMap(({ start, end }) => [start, end]));
}

export function markedRuns(text: string, marks: TextMarks) {
  const highlights = boundaries(marks.highlight);
  const underlines = boundaries(marks.underline);
  const offsets = new Set([...highlights, ...underlines, text.length]);
  const runs = [];
  let start = 0;
  let highlight = false;
  let underline = false;
  // 同类标记互不相接，每经过一个边界就切换一次该标记的状态。
  for (const end of [...offsets].sort((a, b) => a - b)) {
    if (end > start) {
      runs.push({ start, text: text.slice(start, end), highlight, underline });
    }
    if (highlights.has(end)) {
      highlight = !highlight;
    }
    if (underlines.has(end)) {
      underline = !underline;
    }
    start = end;
  }
  return runs;
}
