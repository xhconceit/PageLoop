import { describe, expect, it, vi } from "vitest";
import type { QuizQuestion } from "./index";
import {
  adjacentSections,
  applyPracticeAnswer,
  nextPracticeStep,
  openPracticeAt,
  type PracticeAnswer,
  type PracticeSession,
  practiceGroup,
  practiceSections,
  questionInProgress,
  resumePracticeTarget,
  selectPracticePage,
} from "./practice";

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
    expect(practiceSections(book.sections, questions)).toEqual([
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
    const sections = practiceSections(book.sections, all);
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

  it("教材页码与独立章节首题同号时保持各自题序，切回章节恢复上次作答位置", () => {
    const section = { title: "第 1 页", startLine: 1 };
    const extra: QuizQuestion = {
      number: 1,
      section: "拓展",
      sectionStartLine: null,
      groupNumber: 1,
      prompt: "默认路由？",
      referenceAnswer: "/0",
    };
    const all = [
      extra,
      { ...extra, number: 2 },
      {
        number: 3,
        section: section.title,
        sectionStartLine: 1,
        prompt: "前缀？",
        referenceAnswer: "/24",
      },
    ];
    const session: PracticeSession = {
      pages: { 1: 1 },
      independent: { activeGroup: 1, pages: { 1: 2 } },
      answers: {},
    };
    const group = practiceGroup(section, all, session.independent);
    expect(group.title).toBe("拓展");
    expect(group.questions.map((item) => item.number)).toEqual([1, 2]);
    expect(selectPracticePage(session, all, 1, 3)).toBeUndefined();
    expect(selectPracticePage(session, all, 1, 2)?.changed).toBe(false);
    expect(openPracticeAt(session, all, 3, "question")).toEqual({
      sectionStartLine: 1,
      practice: {
        pages: { 1: 1 },
        independent: { activeGroup: null, pages: { 1: 2 } },
        answers: {},
      },
    });
    expect(openPracticeAt(session, all, 1, "section")?.practice.independent?.pages).toEqual({
      1: 2,
    });
    expect(openPracticeAt(session, all, 1, "question")?.practice.independent?.pages).toEqual({
      1: 1,
    });
  });

  it("跨节的迟到操作不修改会话，当前组按原题号作答且不改题序", () => {
    const session = { pages: { 7: 2 }, answers: {} };
    const edit = { type: "edit", draft: "最长匹配" } as const;
    expect(applyPracticeAnswer(session, questions, 7, 2, edit)).toBe(session);
    const next = applyPracticeAnswer(session, questions, 7, 3, edit);
    expect(next.answers).toMatchObject({ 3: { draft: "最长匹配" } });
    expect(next.pages).toBe(session.pages);
    expect(session.answers).toEqual({});
  });

  it("只读一次已有作答，跳过已掌握的当前题，找到原题序中第一个空缺", () => {
    const read = vi.fn(() => correct);
    const answers = {
      get 1() {
        return read();
      },
      2: correct,
      4: correct,
    };
    const summary = { completed: 3, finished: false };
    expect(resumePracticeTarget(5, answers, 4, summary)).toEqual({ number: 3, intent: "continue" });
    expect(read).toHaveBeenCalledTimes(1);
    expect(resumePracticeTarget(5, answers, 5, summary)?.number).toBe(5);
  });

  it("同类错题或待自评题优先当前题，忽略范围外的记录", () => {
    const mistake = { ...correct, result: "incorrect" } as const;
    const waiting = { ...correct, result: null };
    const summary = { completed: 2, finished: false };
    expect(resumePracticeTarget(3, { 1: mistake, 3: mistake }, 3, summary)).toEqual({
      number: 3,
      intent: "mistake",
    });
    expect(resumePracticeTarget(3, { 1: waiting, 3: waiting, 4: mistake }, 3, summary)).toEqual({
      number: 3,
      intent: "continue",
    });
  });

  it("继续练习优先当前题的草稿，其次其他草稿、错题和待自评题", () => {
    const draft = { draft: "待完成", submitted: null, result: null, retrying: false };
    const mistake = { ...correct, result: "incorrect" } as const;
    const waiting = { ...correct, result: null };
    const summary = { completed: 1, finished: false };
    const current = questions[2];
    const answers = { 1: draft, 2: mistake, 3: draft };
    expect(resumePracticeTarget(questions.length, answers, current?.number ?? 0, summary)).toEqual({
      number: 3,
      intent: "continue",
    });
    expect(
      resumePracticeTarget(
        questions.length,
        { ...answers, 3: waiting },
        current?.number ?? 0,
        summary,
      )?.number,
    ).toBe(1);
    expect(
      resumePracticeTarget(
        questions.length,
        { 2: mistake, 3: waiting },
        current?.number ?? 0,
        summary,
      ),
    ).toEqual({
      number: 2,
      intent: "mistake",
    });
    expect(
      resumePracticeTarget(questions.length, { 3: waiting }, current?.number ?? 0, summary)?.number,
    ).toBe(3);
  });
});
