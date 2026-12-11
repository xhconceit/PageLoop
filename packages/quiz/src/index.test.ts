import { describe, expect, it } from "vitest";
import routingQuiz from "../../../examples/路由选择入门.json?raw";
import { parseQuiz } from "./index";

const sections = [
  { title: "1.1 默认路由", startLine: 3 },
  { title: "1.2 最长前缀匹配", startLine: 7 },
];
const question = {
  section: "1.1 默认路由",
  prompt: "什么时候会用到默认路由？",
  referenceAnswer: "目的地址没有匹配到更具体的路由时。",
};

describe("parseQuiz", () => {
  it("读取带 BOM 的样例题库，两道题按文件顺序匹配至原教材的小节行号", () => {
    expect(parseQuiz(`\uFEFF${routingQuiz}`, sections)).toEqual([
      { number: 1, ...question, sectionStartLine: 3 },
      {
        number: 2,
        section: "1.2 最长前缀匹配",
        prompt: "一个目的地址同时匹配 /16 和 /24 两条路由，应优先选择哪条？为什么？",
        referenceAnswer: "选择 /24，因为它的匹配前缀更长。",
        sectionStartLine: 7,
      },
    ]);
  });

  it("同一小节的相同题目仍有各自的题号，未引用的同名小节不影响导入", () => {
    const text = JSON.stringify({ questions: [question, question] });
    expect(parseQuiz(text, [...sections, { title: "1.2 最长前缀匹配", startLine: 15 }])).toEqual([
      { number: 1, ...question, sectionStartLine: 3 },
      { number: 2, ...question, sectionStartLine: 3 },
    ]);
  });

  it("整份题库报错时，逐题指出不完整、歧义和多余空白的小节标题", () => {
    const text = JSON.stringify({
      questions: [
        question,
        { ...question, section: "1.1" },
        { ...question, section: "1.2 最长前缀匹配" },
        { ...question, section: "1.1 默认路由 " },
      ],
    });
    const duplicate = { title: "1.2 最长前缀匹配", startLine: 15 };
    expect(() => parseQuiz(text, [...sections, duplicate])).toThrow(
      [
        "第 2 题：教材中找不到小节「1.1」，请核对完整标题和编号。",
        "第 3 题：教材中有多个同名小节「1.2 最长前缀匹配」，无法确定题目归属。",
        "第 4 题：教材中找不到小节「1.1 默认路由 」，请核对完整标题和编号。",
      ].join("\n"),
    );
  });

  it("校验每道题的对象结构与三个非空文字字段，一次报告所有出错题目", () => {
    const text = JSON.stringify({
      questions: [null, { section: "  ", prompt: 7 }, { ...question, referenceAnswer: null }],
    });
    expect(() => parseQuiz(text, sections)).toThrow(
      [
        "第 1 题：题目应是包含 section、prompt 和 referenceAnswer 的对象。",
        "第 2 题：字段 section 应填写非空字符串。字段 prompt 应填写非空字符串。字段 referenceAnswer 应填写非空字符串。",
        "第 3 题：字段 referenceAnswer 应填写非空字符串。",
      ].join("\n"),
    );
  });

  it.each([
    ["空白文件", "\uFEFF \n", /文件为空/],
    ["JSON 写错", "{questions:", /JSON 格式有误/],
    ["根为数组", "[]", /最外层.*对象/],
    ["缺少 questions", "{}", /questions 数组/],
    ["questions 类型错误", '{"questions":{}}', /questions 数组/],
    ["没有题目", '{"questions":[]}', /没有题目/],
  ])("拒绝%s，指出题库文件的问题", (_, text, reason) => {
    expect(() => parseQuiz(text, sections)).toThrow(reason);
  });
});
