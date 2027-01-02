import { describe, expect, it } from "vitest";
import { isMarked, markedRuns, type TextMarks, toggleMark } from "./text-marks";

describe("正文标记", () => {
  it("部分覆盖时补齐选区，并合并两端重叠或相邻的同类标记", () => {
    const marks: TextMarks = {
      highlight: [
        { start: 0, end: 3 },
        { start: 5, end: 7 },
      ],
      underline: [{ start: 2, end: 4 }],
    };
    const range = { start: 1, end: 5 };
    expect(isMarked(marks, "highlight", range)).toBe(false);
    expect(toggleMark(marks, "highlight", range)).toEqual({
      highlight: [{ start: 0, end: 7 }],
      underline: [{ start: 2, end: 4 }],
    });
    expect(marks.highlight[0]?.end).toBe(3);
  });

  it("在已标记范围内取消选区，保留两侧的标记", () => {
    const marks: TextMarks = { highlight: [], underline: [{ start: 1, end: 8 }] };
    const range = { start: 3, end: 5 };
    expect(isMarked(marks, "underline", range)).toBe(true);
    const split = toggleMark(marks, "underline", range);
    expect(split.underline).toEqual([
      { start: 1, end: 3 },
      { start: 5, end: 8 },
    ]);
    expect(toggleMark(split, "underline", { start: 1, end: 3 }).underline).toEqual([
      { start: 5, end: 8 },
    ]);
  });

  it("按 UTF-16 偏移切分跨段的高亮和下划线，保留重叠样式和原文", () => {
    const marks: TextMarks = {
      highlight: [{ start: 0, end: 5 }],
      underline: [{ start: 2, end: 6 }],
    };
    expect(markedRuns("📖甲\n\n乙。", marks)).toEqual([
      { start: 0, text: "📖", highlight: true, underline: false },
      { start: 2, text: "甲\n\n", highlight: true, underline: true },
      { start: 5, text: "乙", highlight: false, underline: true },
      { start: 6, text: "。", highlight: false, underline: false },
    ]);
  });

  it("没有标记时保留整段文字，不生成空片段", () => {
    const marks: TextMarks = { highlight: [], underline: [] };
    expect(markedRuns("正文", marks)).toEqual([
      { start: 0, text: "正文", highlight: false, underline: false },
    ]);
    expect(markedRuns("", marks)).toEqual([]);
  });
});
