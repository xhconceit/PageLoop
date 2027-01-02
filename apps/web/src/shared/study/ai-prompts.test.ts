import { parseQuiz, type QuizQuestion } from "@pageloop/quiz";
import { parseTextbook } from "@pageloop/reader";
import { expect, it } from "vitest";
import book from "../../../../../examples/路由选择入门.txt?raw";
import { answerPrompt, quizPrompt } from "./ai-prompts";

it("出题提示词的完整示例能直接导入，题目与教材两节一一对应", () => {
  const { sections } = parseTextbook(book, "路由选择入门");
  const content = quizPrompt.getContent();
  const json = content.slice(content.indexOf("\n{\n"));
  const questions = parseQuiz(json, sections);
  expect(questions.map((item) => item.sectionStartLine)).toEqual([3, 7]);
  expect(questions[1]?.section).toBe("1.2 最长前缀匹配");
  expect(sections[1]?.body).toContain(questions[1]?.quote);
});

it("填空提示给出空位和已有输入，不带可接受答案、解析或可能泄题的原文", () => {
  const text = answerPrompt(
    {
      type: "fill_blank",
      section: "1.2 最长前缀匹配",
      number: 3,
      sectionStartLine: 7,
      prompt: "按（1）原则优先选择（2）。",
      labels: ["匹配规则", "优先前缀"],
      answer: [["最长匹配", "最具体匹配"], ["/24"]],
      quote: "原文中的正确依据",
      explanation: "解析中的解题步骤",
    },
    { draft: ["先到先得", ""], submitted: null, result: null, retrying: false },
  ).getContent();
  expect(text).toContain("本次任务为「提示」");
  expect(text).toContain("优先前缀");
  expect(text).toContain("先到先得");
  expect(text).not.toMatch(/最长匹配|最具体匹配|\/24|原文中的正确依据|解析中的解题步骤/);
});

it("多选题重答仅带当前选择，错题回看只讲解上次实际提交的答案", () => {
  const question: QuizQuestion = {
    type: "multiple_choice",
    section: "独立练习",
    number: 1,
    sectionStartLine: null,
    groupNumber: 1,
    prompt: "哪些是偶数？",
    options: { A: "二", B: "三", C: "四" },
    answer: ["A", "C"],
    explanation: "能被二整除。",
  };
  const answer = { draft: ["C"], submitted: ["B"], result: "incorrect" as const, retrying: true };
  const retry = answerPrompt(question, answer).getContent();
  expect(retry).toContain('"A": "二"');
  expect(retry).not.toContain("能被二整除。");
  expect(retry).not.toContain('"正确答案"');
  expect(retry).toMatch(/"我的作答":\s*\[\s*"C"\s*\]/);
  const review = answerPrompt(question, answer, "mistake").getContent();
  expect(review).toContain("本次任务为「讲解」");
  expect(review).toMatch(/"我的作答":\s*\[\s*"B"\s*\]/);
  expect(review).toContain("能被二整除。");
  expect(review).toMatch(/"正确答案":\s*\[\s*"A",\s*"C"\s*\]/);
});
