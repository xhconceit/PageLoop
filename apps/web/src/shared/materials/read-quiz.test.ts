import { parseBookFile } from "@pageloop/reader";
import { describe, expect, it, vi } from "vitest";
import routingQuiz from "../../../../../examples/路由选择入门.json?raw";
import routingBook from "../../../../../examples/路由选择入门.txt?raw";
import { readQuiz } from "./read-quiz";

describe("准备导入资料", () => {
  it("题库超过文件大小上限时，在读取文件前拒绝", async () => {
    const book = await parseBookFile(new File([routingBook], "教材.txt"));
    const file = new File([routingQuiz], "练习.json");
    vi.spyOn(file, "size", "get").mockReturnValue(128 * 1024 * 1024 + 1);
    const read = vi.spyOn(file, "arrayBuffer");
    await expect(readQuiz(file, book)).rejects.toThrow("128 MiB");
    expect(read).not.toHaveBeenCalled();
  });

  it("重开时也按原件字节数检查题库大小", async () => {
    const book = await parseBookFile(new File([routingBook], "教材.txt"));
    const bytes = new TextEncoder().encode(routingQuiz);
    vi.spyOn(bytes, "byteLength", "get").mockReturnValue(128 * 1024 * 1024 + 1);
    await expect(readQuiz({ name: "练习.json", bytes }, book)).rejects.toThrow("128 MiB");
  });

  it("保留题库开头的一个 BOM，拒绝重复 BOM", async () => {
    const book = await parseBookFile(new File([routingBook], "教材.txt"));
    const source = `\uFEFF${routingQuiz}`;
    const file = new File([source], "练习.json");
    const quiz = await readQuiz(file, book);
    expect(quiz.source).toBe(source);
    expect(await readQuiz(file, book, undefined, "strict")).toEqual(quiz);
    const invalid = new File(["\uFEFF", source], "练习.json");
    await expect(readQuiz(invalid, book)).rejects.toThrow(/JSON 格式/);
    await expect(readQuiz(invalid, book, undefined, "strict")).rejects.toThrow(/JSON 格式/);
  });

  it.each(["含:冒号.json", "分\\隔.json", "制\t表.json"])(
    "非法的题库文件名 %s 阻止导入、复用和重开",
    async (name) => {
      const book = await parseBookFile(new File([routingBook], "教材.txt"));
      const file = new File([routingQuiz], name);
      await expect(readQuiz(file, book)).rejects.toThrow(/题库文件名/);
      await expect(readQuiz({ name, source: routingQuiz }, book)).rejects.toThrow(/题库文件名/);
      const bytes = new TextEncoder().encode(routingQuiz);
      await expect(readQuiz({ name, bytes }, book, undefined, "strict")).rejects.toThrow(
        /题库文件名/,
      );
      await expect(readQuiz(file, book, undefined, "strict")).rejects.toThrow(/题库文件名/);
    },
  );

  it("教材没有书名时只去掉文件名最后的 TXT 扩展名", async () => {
    const book = await parseBookFile(new File(["1.1 默认路由\n正文"], "网络.第八版.TXT"));
    expect(book.title).toBe("网络.第八版");
  });

  it("按本次选择的教材重新匹配题库，节选中缺失的小节可以独立练习", async () => {
    const book = await parseBookFile(new File([routingBook], "教材.txt"));
    const file = new File([routingQuiz], "章节练习.JSON");
    const quiz = await readQuiz(file, book);
    expect(quiz.fileName).toBe("章节练习.JSON");
    expect(quiz.questions[1]?.section).toBe("1.2 最长前缀匹配");

    const shorterBook = await parseBookFile(new File(["1.1 默认路由\n正文"], "节选.txt"));
    const mixed = await readQuiz(file, shorterBook);
    expect(mixed.questions).toMatchObject([
      { number: 1, section: "1.1 默认路由", sectionStartLine: 1 },
      { number: 2, section: "1.2 最长前缀匹配", sectionStartLine: null, groupNumber: 2 },
    ]);
    expect(mixed.source).toBe(routingQuiz);
    expect(quiz.questions[1]?.sectionStartLine).toBe(7);
  });

  it("严格模式下仍报告具体题号和缺失的小节，供重开校验", async () => {
    const shorterBook = await parseBookFile(new File(["1.1 默认路由\n正文"], "节选.txt"));
    const file = new File([routingQuiz], "章节练习.JSON");
    await expect(readQuiz(file, shorterBook, undefined, "strict")).rejects.toThrow(
      "第 2 题：教材中找不到小节「1.2 最长前缀匹配」",
    );
  });

  it("题库不是 UTF-8 时保留文件读取错误", async () => {
    const book = await parseBookFile(new File([routingBook], "教材.txt"));
    const bytes = new Uint8Array([0xff]);
    const file = new File([bytes], "练习.json");
    const message = "无法读取题库，请确认文件为 UTF-8 编码的文本后重试。";
    await expect(readQuiz(file, book)).rejects.toThrow(message);
    await expect(readQuiz({ name: file.name, bytes }, book)).rejects.toThrow(message);
  });
});
