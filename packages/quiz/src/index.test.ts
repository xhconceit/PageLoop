import { describe, expect, it } from "vitest";
import routingQuiz from "../../../examples/路由选择入门.json?raw";
import contract from "../../../tests/fixtures/quiz-contract.json";
import { parseQuiz, questionTypeLabel } from "./index";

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
  it.each(contract.valid)("与桌面存储及备份共同接受 $name", ({ source }) => {
    expect(parseQuiz(source, sections)).toHaveLength(2);
  });

  it.each(contract.invalid)("与桌面存储及备份共同拒绝 $name", ({ source, field }) => {
    expect(() => parseQuiz(source, sections)).toThrow(field);
    expect(() => parseQuiz(source, sections, "auto")).toThrow(field);
  });

  it("未知字段和重复键都要指明题号，不能把字符串中的标点看作键", () => {
    const start = `{"questions":[${JSON.stringify(question)},`;
    expect(() => parseQuiz(`${start}{"prompt":"甲","prompt":"乙"}]}`, sections)).toThrow(
      /第 2 题.*prompt.*重复/,
    );
    const extra = { ...question, prompt: '含有 },"prompt": 的正文', id: 2 };
    expect(() => parseQuiz(`${start + JSON.stringify(extra)}]}`, sections)).toThrow(/第 2 题.*id/);
  });

  it("只统计字符串外的 JSON 结构，超过备份读取限额时拒绝导入", () => {
    const text = JSON.stringify({ questions: [{ ...question, prompt: "{[,".repeat(50_000) }] });
    expect(parseQuiz(text, sections)).toHaveLength(1);
    const deep = `{"questions":${"[".repeat(32)}0${"]".repeat(32)}}`;
    expect(() => parseQuiz(deep, sections)).toThrow(/32 层/);
    const many = JSON.stringify({ questions: Array(32_769).fill(question) });
    expect(() => parseQuiz(many, sections)).toThrow(/131072/);
  });

  it("自动匹配时同一题库可混用教材小节、PDF 页码和自定义章节", () => {
    const pages = [
      { title: "1.1 默认路由", aliases: ["第 1 页"], startLine: 1 },
      { title: "第 2 页", aliases: ["第 2 页"], startLine: 2 },
    ];
    const custom = { ...question, section: "上册 · 网络及信息安全知识点总结" };
    const byPage = { ...question, section: "第 2 页" };
    const other = { ...question, section: "下册 · 复习" };
    const text = JSON.stringify({ questions: [question, custom, byPage, other, custom] });
    expect(parseQuiz(text, pages, "auto")).toStrictEqual([
      { ...question, number: 1, sectionStartLine: 1 },
      { ...custom, number: 2, sectionStartLine: null, groupNumber: 2 },
      { ...byPage, number: 3, sectionStartLine: 2 },
      { ...other, number: 4, sectionStartLine: null, groupNumber: 4 },
      { ...custom, number: 5, sectionStartLine: null, groupNumber: 2 },
    ]);
  });

  it("同名标题无法确定页码时按题库章节分组，显式填写的页码仍可定位", () => {
    const pages = [
      { title: "1.1 默认路由", aliases: ["第 1 页"], startLine: 1 },
      { title: "1.1 默认路由", aliases: ["第 2 页"], startLine: 2 },
    ];
    const byPage = { ...question, section: "第 1 页" };
    const text = JSON.stringify({ questions: [question, byPage, question] });
    expect(parseQuiz(text, pages, "auto")).toStrictEqual([
      { ...question, number: 1, sectionStartLine: null, groupNumber: 1 },
      { ...byPage, number: 2, sectionStartLine: 1 },
      { ...question, number: 3, sectionStartLine: null, groupNumber: 1 },
    ]);
  });

  it("整份题库的章节均不匹配时仍按原题号分组，换回原教材后重新定位", () => {
    const scan = [{ title: "第 1 页", startLine: 1 }];
    expect(parseQuiz(routingQuiz, scan, "auto")).toMatchObject([
      { number: 1, section: "1.1 默认路由", sectionStartLine: null, groupNumber: 1 },
      { number: 2, section: "1.2 最长前缀匹配", sectionStartLine: null, groupNumber: 2 },
    ]);
    expect(parseQuiz(routingQuiz, sections, "auto")).toStrictEqual(
      parseQuiz(routingQuiz, sections),
    );
  });

  it("自动分组仍校验章节名、题干、摘录和答案", () => {
    const text = JSON.stringify({
      questions: [
        { ...question, section: "  " },
        { ...question, section: "复习", prompt: "", quote: null, referenceAnswer: "" },
        {
          ...question,
          section: "复习",
          type: "single_choice",
          options: { A: "甲", B: "乙" },
          answer: "C",
        },
      ],
    });
    expect(() => parseQuiz(text, sections, "auto")).toThrow(
      /第 1 题：字段 section.*\n第 2 题：字段 prompt.*quote.*referenceAnswer.*\n第 3 题：答案「C」不在 options 中/,
    );
  });

  it("题目可附带原文摘录，传入时须为非空文字", () => {
    const quiz = (quote: unknown) => JSON.stringify({ questions: [{ ...question, quote }] });
    expect(parseQuiz(quiz("默认路由转发"), sections)[0]?.quote).toBe("默认路由转发");
    expect(() => parseQuiz(quiz(" "), sections)).toThrow(/第 1 题.*quote/);
    expect(() => parseQuiz(quiz(123), sections)).toThrow(/第 1 题.*quote/);
  });

  it("同页多个标题和页码都指向同一页，重复出现在其他页的标题不能猜测归属", () => {
    const first = { title: "1.1 默认路由", aliases: ["第 1 页", "1.2 最长前缀匹配"], startLine: 1 };
    expect(parseQuiz(routingQuiz, [first]).map((item) => item.sectionStartLine)).toEqual([1, 1]);
    const pageQuiz = JSON.stringify({ questions: [{ ...question, section: "第 1 页" }] });
    expect(parseQuiz(pageQuiz, [first])[0]?.sectionStartLine).toBe(1);
    expect(() =>
      parseQuiz(routingQuiz, [first, { title: "1.2 最长前缀匹配", startLine: 2 }]),
    ).toThrow(/多个同名小节/);
  });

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

  it("混合题库按原顺序匹配小节，保留题型、选项、可接受答案与解析", () => {
    const single = {
      section: "1.2 最长前缀匹配",
      type: "single_choice",
      prompt: "两条路由都匹配，优先选哪条？",
      options: { A: "/16", B: "/24" },
      answer: "B",
      explanation: "匹配前缀越长，路由越具体。",
    };
    const multiple = {
      section: "1.1 默认路由",
      type: "multiple_choice",
      prompt: "哪些可以表示 IPv4 默认路由？",
      options: { A: "0.0.0.0/0", B: "0.0.0.0/32", C: "默认前缀" },
      answer: ["C", "A"],
    };
    const fill = {
      section: "1.2 最长前缀匹配",
      type: "fill_blank",
      prompt: "IPv4 地址长多少位？/24 前缀对应多少位主机号？",
      labels: ["地址位数", "主机号位数"],
      answer: [["32", "32 位"], ["8"]],
      referenceAnswer: "32 位和 8 位。",
    };
    const short = { ...question, type: "short_answer" };
    const essay = {
      section: "1.2 最长前缀匹配",
      type: "essay",
      prompt: "结合默认路由、/16 和 /24，论述路由器如何选择转发路径。",
      referenceAnswer:
        "路由器优先选择匹配前缀最长的路由。\n同时匹配 /16 和 /24 时选 /24，找不到更具体的匹配时才使用默认路由。",
    };
    const mixedFill = { ...fill, answer: [["32", "32 位"], "8"] };
    const text = JSON.stringify({
      questions: [single, multiple, mixedFill, short, question, essay],
    });
    const result = parseQuiz(text, sections);
    expect(result).toStrictEqual([
      { ...single, number: 1, sectionStartLine: 7 },
      { ...multiple, number: 2, sectionStartLine: 3 },
      { ...fill, number: 3, sectionStartLine: 7 },
      { ...short, number: 4, sectionStartLine: 3 },
      { ...question, number: 5, sectionStartLine: 3 },
      { ...essay, number: 6, sectionStartLine: 7 },
    ]);
    expect(result.map(questionTypeLabel)).toEqual([
      "单选题",
      "多选题",
      "填空题",
      "简答题",
      "简答题",
      "论述题",
    ]);
  });

  it("多选允许只有一个正确选项，填空允许省略空位名称", () => {
    const base = { section: "1.1 默认路由", prompt: "默认路由的前缀长度是多少？" };
    const choice = {
      ...base,
      type: "multiple_choice",
      options: { A: "0", B: "32" },
      answer: ["A"],
    };
    const fill = { ...base, type: "fill_blank", answer: [["0"]] };
    expect(parseQuiz(JSON.stringify({ questions: [choice, fill] }), sections)).toStrictEqual([
      { ...choice, number: 1, sectionStartLine: 3 },
      { ...fill, number: 2, sectionStartLine: 3 },
    ]);
  });

  const choiceFields = { type: "single_choice", options: { A: "零", B: "一" }, answer: "A" };
  const multipleFields = { ...choiceFields, type: "multiple_choice" };
  const fillFields = { type: "fill_blank", answer: [["0"]] };
  it.each([
    ["未知题型", { type: "unknown" }, /type.*essay/],
    ["论述题缺少参考答案", { type: "essay", referenceAnswer: undefined }, /referenceAnswer/],
    ["论述题参考答案仅有空白", { type: "essay", referenceAnswer: " \n " }, /referenceAnswer/],
    ["缺少选项", { type: "single_choice", answer: "A" }, /options/],
    ["仅一个选项", { ...choiceFields, options: { A: "零" } }, /options/],
    ["选项名为空", { ...choiceFields, options: { A: "零", " ": "一" } }, /options/],
    ["选项内容为空", { ...choiceFields, options: { A: "零", B: "\t" } }, /options/],
    ["单选答案是数组", { ...choiceFields, answer: ["A"] }, /answer/],
    ["单选答案不在选项内", { ...choiceFields, answer: "toString" }, /toString/],
    ["多选答案为空", { ...multipleFields, answer: [] }, /answer/],
    ["多选答案有空项", { ...multipleFields, answer: ["A", " "] }, /answer/],
    ["多选答案重复", { ...multipleFields, answer: ["A", "A"] }, /重复/],
    ["多选答案不在选项内", { ...multipleFields, answer: ["A", "C"] }, /C/],
    ["没有空位", { ...fillFields, answer: [] }, /answer/],
    ["第二空没有答案", { ...fillFields, answer: [["0"], []] }, /第 2 空/],
    ["有空白备选答案", { ...fillFields, answer: [["0", " "]] }, /第 1 空/],
    ["填空答案含内部换行", { ...fillFields, answer: ["0", ["最长\n匹配"]] }, /第 2 空.*换行/],
    ["空位名称不足", { ...fillFields, answer: ["0", "1"], labels: ["第一空"] }, /labels/],
    ["空位名称为空", { ...fillFields, labels: ["  "] }, /labels/],
    ["解析为空", { ...choiceFields, explanation: " " }, /explanation/],
    ["参考答案为空", { ...fillFields, referenceAnswer: "" }, /referenceAnswer/],
  ])("拒绝%s，指出题号和具体错误", (_, fields, reason) => {
    const text = JSON.stringify({ questions: [question, { ...question, ...fields }] });
    expect(() => parseQuiz(text, sections)).toThrow(new RegExp(`第 2 题：.*${reason.source}`));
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
        "第 1 题：题目应是包含 section、prompt 和对应题型答案的对象。",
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
