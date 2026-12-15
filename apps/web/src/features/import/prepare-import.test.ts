import { describe, expect, it } from "vitest";
import routingQuiz from "../../../../../examples/路由选择入门.json?raw";
import routingBook from "../../../../../examples/路由选择入门.txt?raw";
import { readBook, readQuiz } from "./prepare-import";

describe("准备导入资料", () => {
  it("教材没有书名时只去掉文件名最后的 TXT 扩展名", async () => {
    const book = await readBook(new File(["1.1 默认路由\n正文"], "网络.第八版.TXT"));
    expect(book.title).toBe("网络.第八版");
  });

  it("按本次选择的教材重新匹配题库，节选中缺失的小节可以独立练习", async () => {
    const book = await readBook(new File([routingBook], "教材.txt"));
    const file = new File([routingQuiz], "章节练习.JSON");
    const quiz = await readQuiz(file, book);
    expect(quiz.fileName).toBe("章节练习.JSON");
    expect(quiz.questions[1]?.section).toBe("1.2 最长前缀匹配");

    const shorterBook = await readBook(new File(["1.1 默认路由\n正文"], "节选.txt"));
    const mixed = await readQuiz(file, shorterBook);
    expect(mixed.questions).toMatchObject([
      { number: 1, section: "1.1 默认路由", sectionStartLine: 1 },
      { number: 2, section: "1.2 最长前缀匹配", sectionStartLine: null, groupNumber: 2 },
    ]);
    expect(mixed.source).toBe(routingQuiz);
    expect(quiz.questions[1]?.sectionStartLine).toBe(7);
  });

  it("严格模式下仍报告具体题号和缺失的小节，供旧记录恢复校验", async () => {
    const shorterBook = await readBook(new File(["1.1 默认路由\n正文"], "节选.txt"));
    const file = new File([routingQuiz], "章节练习.JSON");
    await expect(readQuiz(file, shorterBook, undefined, "strict")).rejects.toThrow(
      "第 2 题：教材中找不到小节「1.2 最长前缀匹配」",
    );
  });

  it("题库不是 UTF-8 时保留文件读取错误", async () => {
    const book = await readBook(new File([routingBook], "教材.txt"));
    const file = new File([new Uint8Array([0xff])], "练习.json");
    await expect(readQuiz(file, book)).rejects.toThrow(
      "无法读取题库，请确认文件为 UTF-8 编码的文本后重试。",
    );
  });
});
