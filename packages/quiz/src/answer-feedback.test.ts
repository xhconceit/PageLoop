import { expect, it } from "vitest";
import { compareChoices, referenceText, submittedText } from "./answer-feedback";
import type { ChoiceQuestion, FillBlankQuestion, WrittenQuestion } from "./index";

const section = { number: 1, section: "1.2 最长前缀匹配", sectionStartLine: 7 };
const multiple: ChoiceQuestion = {
  ...section,
  type: "multiple_choice",
  prompt: "哪些前缀比 /16 长？",
  options: { A: "/24", B: "/8", C: "/32" },
  answer: ["C", "A"],
};

it("多选题忽略选择顺序，漏选按答案顺序列出，多选按作答顺序列出", () => {
  expect(compareChoices(["A", "C"], ["C", "A"])).toEqual({ missing: [], extra: [] });
  expect(compareChoices(["D", "A", "B"], ["E", "A", "C"])).toEqual({
    missing: ["E", "C"],
    extra: ["D", "B"],
  });
});

it("选择题分别按参考答案和实际作答的顺序列出选项，有参考文字时优先使用", () => {
  expect(referenceText(multiple)).toBe("C　/32\nA　/24");
  expect(submittedText(multiple, ["B", "A"])).toBe("B　/8\nA　/24");
  expect(referenceText({ ...multiple, referenceAnswer: "前缀长度大于 16 位。" })).toBe(
    "前缀长度大于 16 位。",
  );
  const single: ChoiceQuestion = {
    ...multiple,
    type: "single_choice",
    prompt: "哪个前缀比 /16 短？",
    answer: "B",
  };
  expect(referenceText(single)).toBe("B　/8");
});

it("填空题逐空列出可接受答案，回看时只显示当次作答原文", () => {
  const question: FillBlankQuestion = {
    ...section,
    type: "fill_blank",
    prompt: "匹配 /16 和 /24 时选择哪条？遵循什么原则？",
    answer: [["/24", "24"], ["最长前缀匹配"]],
  };
  expect(referenceText(question)).toBe("/24 或 24；最长前缀匹配");
  expect(submittedText(question, [" 24 ", "最短"])).toBe("第 1 空　 24 \n第 2 空　最短");
});

it("主观题保留参考答案和分段作答", () => {
  const question: WrittenQuestion = {
    ...section,
    prompt: "为什么选择 /24？",
    referenceAnswer: "它的匹配前缀更长。",
  };
  expect(referenceText(question)).toBe("它的匹配前缀更长。");
  expect(submittedText(question, "两者都匹配。\n/24 更长。")).toBe("两者都匹配。\n/24 更长。");
});
