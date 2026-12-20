import type { ChoiceQuestion, ObjectiveQuestion, QuizQuestion } from "./index";

export function compareChoices(selected: string[], expected: string[]) {
  const selectedKeys = new Set(selected);
  const expectedKeys = new Set(expected);
  // 漏选沿用题库答案顺序，多选沿用实际作答顺序。
  return {
    missing: expected.filter((key) => !selectedKeys.has(key)),
    extra: selected.filter((key) => !expectedKeys.has(key)),
  };
}

function choiceText(question: ChoiceQuestion, keys: string[]) {
  return keys.map((key) => `${key}　${question.options[key]}`).join("\n");
}

function objectiveText(question: ObjectiveQuestion) {
  if (question.type === "fill_blank") {
    return question.answer.map((accepted) => accepted.join(" 或 ")).join("；");
  }
  const keys = question.type === "single_choice" ? [question.answer] : question.answer;
  return choiceText(question, keys);
}

export function referenceText(question: QuizQuestion): string {
  return "answer" in question
    ? question.referenceAnswer || objectiveText(question)
    : question.referenceAnswer;
}

export function submittedText(question: QuizQuestion, value: string | string[]) {
  if (typeof value === "string") {
    return value;
  }
  if ("options" in question) {
    return choiceText(question, value);
  }
  return value.map((text, index) => `第 ${index + 1} 空　${text}`).join("\n");
}
