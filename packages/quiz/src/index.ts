export type QuizQuestion = {
  number: number;
  section: string;
  prompt: string;
  referenceAnswer: string;
  sectionStartLine: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readQuestions(text: string): unknown[] {
  if (!text.trim()) {
    throw new Error("题库文件为空，请选择包含题目的 JSON 文件。");
  }
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("题库 JSON 格式有误，请检查括号、引号和逗号。");
  }
  if (!isRecord(data) || !Array.isArray(data.questions)) {
    throw new Error("题库最外层应是一个对象，且包含 questions 数组。");
  }
  if (data.questions.length === 0) {
    throw new Error("题库中没有题目，请在 questions 数组中至少填写一道题。");
  }
  return data.questions;
}

function readTextField(item: Record<string, unknown>, field: string, issues: string[]): string {
  const value = item[field];
  if (typeof value !== "string" || !value.trim()) {
    issues.push(`字段 ${field} 应填写非空字符串`);
    return "";
  }
  return value;
}

function matchQuestion(
  item: unknown,
  number: number,
  sectionLines: ReadonlyMap<string, number | null>,
): QuizQuestion | string {
  if (!isRecord(item)) {
    return "题目应是包含 section、prompt 和 referenceAnswer 的对象";
  }
  const issues: string[] = [];
  const section = readTextField(item, "section", issues);
  const prompt = readTextField(item, "prompt", issues);
  const referenceAnswer = readTextField(item, "referenceAnswer", issues);
  const sectionStartLine = sectionLines.get(section);
  if (section && sectionStartLine === undefined) {
    issues.push(`教材中找不到小节「${section}」，请核对完整标题和编号`);
  } else if (sectionStartLine === null) {
    issues.push(`教材中有多个同名小节「${section}」，无法确定题目归属`);
  }
  if (issues.length || typeof sectionStartLine !== "number") {
    return issues.join("。");
  }
  return { number, section, prompt, referenceAnswer, sectionStartLine };
}

export function parseQuiz(
  text: string,
  sections: readonly { title: string; startLine: number }[],
): QuizQuestion[] {
  const items = readQuestions(text);
  const sectionLines = new Map<string, number | null>();
  for (const { title, startLine } of sections) {
    sectionLines.set(title, sectionLines.has(title) ? null : startLine);
  }
  const questions: QuizQuestion[] = [];
  const errors: string[] = [];
  for (const [index, item] of items.entries()) {
    const number = index + 1;
    const result = matchQuestion(item, number, sectionLines);
    if (typeof result === "string") {
      errors.push(`第 ${number} 题：${result}。`);
    } else {
      questions.push(result);
    }
  }
  if (errors.length) {
    throw new Error(errors.join("\n"));
  }
  return questions;
}
