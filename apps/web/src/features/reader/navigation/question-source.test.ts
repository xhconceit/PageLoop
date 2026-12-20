import { describe, expect, it } from "vitest";
import { questionSource } from "./question-source";

describe("题目原文摘录", () => {
  it("忽略分页排版中的空白，返回可直接用于正文选区的 UTF-16 偏移", () => {
    const body = "例📘　选择 /24，\n前缀最长。";
    const { range } = questionSource(body, " 选择/24，前缀最长 ");
    expect(range).toEqual({ start: 4, end: 16 });
    expect(body.slice(range?.start, range?.end)).toBe("选择 /24，\n前缀最长");
  });

  it("缺失、找不到或重叠出现多次时均不标记文字", () => {
    expect(questionSource("匹配默认路由")).toEqual({ range: null, notice: "本题未提供原文摘录。" });
    expect(questionSource("匹配默认路由", "前缀最长")).toEqual({
      range: null,
      notice: "未找到摘录。",
    });
    expect(questionSource("一 一一", "一一")).toEqual({ range: null, notice: "摘录出现多次。" });
  });
});
