import { describe, expect, it, vi } from "vitest";
import type { ChoiceQuestion, FillBlankQuestion } from "./index";
import {
  canSubmit,
  checkBlanks,
  isValidSubmission,
  type PracticeAnswer,
  practiceSummary,
  updateAnswer,
} from "./practice-session";

const section = { number: 2, section: "1.2 最长前缀匹配", sectionStartLine: 7 };
const multiple: ChoiceQuestion = {
  ...section,
  type: "multiple_choice",
  prompt: "哪些前缀比 /16 更长？",
  options: { A: "/24", B: "/8", C: "/32" },
  answer: ["A", "C"],
};

const blanks: FillBlankQuestion = {
  ...section,
  type: "fill_blank",
  prompt: "同时匹配 /16 和 /24 时应选哪条？使用了什么原则？",
  answer: [["/24", "24"], ["最长前缀匹配"]],
};

describe("选择题判分", () => {
  it("拒绝空选、无效选项、重复选项和单选题多选", () => {
    expect(canSubmit(multiple, [])).toBe(false);
    expect(canSubmit(multiple, ["D"])).toBe(false);
    expect(canSubmit(multiple, ["A", "A"])).toBe(false);
    const single: ChoiceQuestion = { ...multiple, type: "single_choice", answer: "A" };
    expect(canSubmit(single, ["A", "C"])).toBe(false);
  });

  it.each([
    { draft: ["C", "A"], result: "correct" },
    { draft: ["A"], result: "incorrect" },
    { draft: ["A", "B"], result: "incorrect" },
    { draft: ["A", "B", "C"], result: "incorrect" },
  ])("多选题按集合判分，选择 $draft 得到 $result", ({ draft, result }) => {
    const answer = updateAnswer(multiple, undefined, { type: "edit", draft });
    expect(updateAnswer(multiple, answer, { type: "submit" })).toMatchObject({
      submitted: draft,
      result,
    });
  });
});

describe("填空题判分", () => {
  it("恢复时重新核对判分，重答不能把锁定空换成另一种可接受写法", () => {
    const submitted = [" 24 ", "答错"];
    expect(isValidSubmission(blanks, submitted, "correct")).toBe(false);
    expect(isValidSubmission(blanks, submitted, "incorrect", ["/24", "最长前缀匹配"])).toBe(false);
    expect(isValidSubmission(blanks, submitted, "incorrect", [" 24 ", "最长前缀匹配"])).toBe(true);
  });

  it("缺空或空白时不能提交，判分忽略两端空白并逐空匹配任一可接受答案", () => {
    expect(canSubmit(blanks, ["/24"])).toBe(false);
    expect(canSubmit(blanks, ["/24", "  "])).toBe(false);
    expect(checkBlanks(blanks, [" 24 ", "最短前缀匹配"])).toEqual([true, false]);
    expect(checkBlanks(blanks, ["/24", "最长前缀匹配 "])).toEqual([true, true]);
  });

  it("重试时保留原文并锁定上次正确的空，取消还原上次结果，全对后重答可编辑全部空", () => {
    const first = updateAnswer(blanks, undefined, { type: "edit", draft: [" 24 ", "答错"] });
    const submitted = updateAnswer(blanks, first, { type: "submit" });
    expect(submitted).toMatchObject({ submitted: [" 24 ", "答错"], result: "incorrect" });
    const retry = updateAnswer(blanks, submitted, { type: "retry" });
    expect(retry?.draft).toEqual([" 24 ", "答错"]);
    const corrected = updateAnswer(blanks, retry, { type: "edit", draft: ["/16", "最长前缀匹配"] });
    expect(corrected?.draft).toEqual([" 24 ", "最长前缀匹配"]);
    expect(updateAnswer(blanks, corrected, { type: "cancel" })).toEqual(submitted);
    const correct = updateAnswer(blanks, corrected, { type: "submit" });
    expect(correct?.result).toBe("correct");
    const again = updateAnswer(blanks, correct, { type: "retry" });
    expect(updateAnswer(blanks, again, { type: "edit", draft: ["", ""] })?.draft).toEqual(["", ""]);
  });
});

describe("作答历史和完成状态", () => {
  const summary = (answer?: PracticeAnswer) =>
    practiceSummary({ pages: {}, answers: answer ? { 2: answer } : {} }, 1);

  it("一次读取作答记录就能统计待自评、错题、重答和草稿", () => {
    const records: Record<number, PracticeAnswer> = {
      1: { submitted: "答", result: null, draft: "", retrying: false },
      2: { submitted: "答", result: "incorrect", draft: "", retrying: false },
      3: { submitted: "答", result: "correct", draft: "答", retrying: true },
      4: { submitted: null, result: null, draft: "草稿", retrying: false },
    };
    const ownKeys = vi.fn(Reflect.ownKeys);
    const answers = new Proxy<typeof records>(records, { ownKeys });
    expect(practiceSummary({ pages: {}, answers }, 4)).toEqual({
      completed: 3,
      mastered: 1,
      mistakes: 1,
      hasDraft: true,
      finished: false,
    });
    expect(ownKeys).toHaveBeenCalledTimes(1);
  });

  it("已提交的错题保留到重新提交，取消不会覆盖上轮答案或新增历史", () => {
    const draft = updateAnswer(multiple, undefined, { type: "edit", draft: ["B"] });
    const first = updateAnswer(multiple, draft, { type: "submit" });
    const retry = updateAnswer(multiple, first, { type: "retry" });
    const change = updateAnswer(multiple, retry, { type: "edit", draft: ["A"] });
    expect(summary(change)).toEqual({
      completed: 1,
      mastered: 0,
      mistakes: 1,
      hasDraft: true,
      finished: false,
    });
    expect(updateAnswer(multiple, change, { type: "cancel" })).toEqual(first);
    const second = updateAnswer(multiple, change, { type: "submit" });
    expect(second?.history).toEqual([{ round: 1, submitted: ["B"], result: "incorrect" }]);
    const editing = updateAnswer(multiple, second, { type: "retry" });
    const corrected = updateAnswer(multiple, editing, { type: "edit", draft: ["A", "C"] });
    const final = updateAnswer(multiple, corrected, { type: "submit" });
    expect(final?.history).toEqual([
      { round: 1, submitted: ["B"], result: "incorrect" },
      { round: 2, submitted: ["A"], result: "incorrect" },
    ]);
    expect(summary(final)).toEqual({
      completed: 1,
      mastered: 1,
      mistakes: 0,
      hasDraft: false,
      finished: true,
    });
    expect(summary(updateAnswer(multiple, final, { type: "retry" })).finished).toBe(false);
  });

  it("空白输入、已提交待自评和没有题库均不计为草稿或完成", () => {
    expect(
      summary(updateAnswer(blanks, undefined, { type: "edit", draft: ["  ", ""] })),
    ).toMatchObject({ finished: false, hasDraft: false });
    expect(
      summary({ draft: "", submitted: "选 /16", result: null, retrying: false }),
    ).toMatchObject({ completed: 1, finished: false, hasDraft: false, mistakes: 0 });
    expect(practiceSummary({ pages: {}, answers: {} }, 0)).toMatchObject({
      finished: false,
      hasDraft: false,
    });
  });
});
