import type { QuizQuestion } from "@pageloop/quiz";
import { describe, expect, it } from "vitest";
import {
  adjacentSections,
  nextPracticeStep,
  practiceSections,
  questionInProgress,
} from "./practice-navigation";
import type { PracticeAnswer } from "./practice-session";

const book = {
  title: "路由",
  sections: [
    { title: "1.1 默认路由", startLine: 1, body: "" },
    { title: "1.2 补充", startLine: 4, body: "" },
    { title: "1.3 前缀", startLine: 7, body: "" },
  ],
};
const questions: QuizQuestion[] = [
  { number: 1, sectionStartLine: 7, section: "1.3 前缀", prompt: "前缀？", referenceAnswer: "/24" },
  {
    number: 2,
    sectionStartLine: 1,
    section: "1.1 默认路由",
    prompt: "长度？",
    referenceAnswer: "0",
  },
  {
    number: 3,
    sectionStartLine: 7,
    section: "1.3 前缀",
    prompt: "规则？",
    referenceAnswer: "最长",
  },
];
const correct: PracticeAnswer = {
  draft: "",
  submitted: "已作答",
  result: "correct",
  retrying: false,
};

describe("练习导航", () => {
  it("按起始行取节内页码，未作答时返回本节首题，无题小节不借用其他节的题号", () => {
    expect(questionInProgress(questions, 7, {})?.number).toBe(1);
    expect(questionInProgress(questions, 7, { 7: 2 })?.number).toBe(3);
    expect(questionInProgress(questions, 4, { 7: 2 })).toBeUndefined();
  });

  it("按教材顺序跳过无题小节，保留各节首题的原题号", () => {
    expect(practiceSections(book, questions)).toEqual([
      { index: 0, title: "1.1 默认路由", startLine: 1, firstNumber: 2 },
      { index: 2, title: "1.3 前缀", startLine: 7, firstNumber: 1 },
    ]);
    expect(nextPracticeStep(questions, {}, 2, 1)).toEqual({ number: 1, resume: false });
  });

  it("自定义章节按首题顺序排在教材之后，交错题号按各组题序继续", () => {
    const extra = (number: number, groupNumber: number, section: string) => ({
      number,
      section,
      sectionStartLine: null,
      groupNumber,
      prompt: "复习",
      referenceAnswer: "答案",
    });
    const upper = extra(4, 4, "上册");
    const lower = extra(5, 5, "下册");
    const all = [...questions, upper, lower, extra(6, 4, "上册")];
    const sections = practiceSections(book, all);
    expect(sections.map((section) => section.firstNumber)).toEqual([2, 1, 4, 5]);
    expect(adjacentSections(sections, 2, { sectionStartLine: 7 }).next?.title).toBe("上册");
    expect(adjacentSections(sections, 0, upper)).toMatchObject({
      previous: { title: "1.3 前缀" },
      next: { title: "下册" },
    });
    expect(adjacentSections(sections, 0, lower).next).toBeUndefined();
    const independent = { activeGroup: 4, pages: { 4: 2 } };
    expect(questionInProgress(all, 7, { 7: 1 }, independent)?.number).toBe(6);
    expect(
      questionInProgress(all, 7, { 7: 1 }, { ...independent, activeGroup: null })?.number,
    ).toBe(1);
  });

  it("末题按原题号补做，处于重答中的题仍需继续", () => {
    const retry = { ...correct, retrying: true };
    expect(nextPracticeStep(questions, { 1: correct, 2: retry }, 3, undefined)).toEqual({
      number: 2,
      resume: true,
    });
    expect(nextPracticeStep(questions, { 1: correct, 2: correct }, 3, undefined)).toBeUndefined();
  });

  it("最后一个待自评题留在原位，完成后可继续顺序浏览", () => {
    const answers = { 1: correct, 3: correct };
    expect(nextPracticeStep(questions, answers, 2, 1)).toBeUndefined();
    expect(nextPracticeStep(questions, { ...answers, 2: correct }, 2, 1)).toEqual({
      number: 1,
      resume: false,
    });
  });
});
