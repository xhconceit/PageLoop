type QuestionBase = {
  number: number;
  section: string;
  prompt: string;
  sectionStartLine: number;
  quote?: string;
};

type ShortAnswer = { type?: "short_answer"; referenceAnswer: string };
type Essay = { type: "essay"; referenceAnswer: string };

type Feedback = { explanation?: string; referenceAnswer?: string };

type Choice = { options: Record<string, string> } & (
  | { type: "single_choice"; answer: string }
  | { type: "multiple_choice"; answer: string[] }
);

type FillBlank = { type: "fill_blank"; answer: string[][]; labels?: string[] };

export type ShortAnswerQuestion = QuestionBase & ShortAnswer;
export type EssayQuestion = QuestionBase & Essay;
export type WrittenQuestion = ShortAnswerQuestion | EssayQuestion;
export type ChoiceQuestion = QuestionBase & Choice & Feedback;
export type FillBlankQuestion = QuestionBase & FillBlank & Feedback;
export type ObjectiveQuestion = ChoiceQuestion | FillBlankQuestion;
export type QuizQuestion = WrittenQuestion | ObjectiveQuestion;

const typeLabels = {
  short_answer: "简答题",
  essay: "论述题",
  single_choice: "单选题",
  multiple_choice: "多选题",
  fill_blank: "填空题",
};

export function questionTypeLabel(question: QuizQuestion): string {
  return typeLabels[question.type ?? "short_answer"];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.every(isText);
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
  if (!isText(value)) {
    issues.push(`字段 ${field} 应填写非空字符串`);
    return "";
  }
  return value;
}

function isOptions(value: unknown): value is Record<string, string> {
  if (!isRecord(value)) {
    return false;
  }
  const entries = Object.entries(value);
  return entries.length >= 2 && entries.every(([key, text]) => isText(key) && isText(text));
}

function readChoice(type: Choice["type"], options: unknown, answer: unknown): Choice | string {
  if (!isOptions(options)) {
    return "字段 options 应包含至少两个选项，选项编号和内容均须为非空字符串";
  }
  if (type === "single_choice") {
    if (!isText(answer)) {
      return "单选题的 answer 应填写一个选项编号";
    }
    return Object.hasOwn(options, answer)
      ? { type, options, answer }
      : `答案「${answer}」不在 options 中`;
  }
  if (!isTextList(answer)) {
    return "多选题的 answer 应为至少包含一个非空选项编号的数组";
  }
  if (new Set(answer).size !== answer.length) {
    return "多选题的 answer 中有重复的选项编号";
  }
  const missing = answer.find((key) => !Object.hasOwn(options, key));
  return missing ? `答案「${missing}」不在 options 中` : { type, options, answer };
}

function readBlanks(answer: unknown, labels: unknown): FillBlank | string {
  if (!Array.isArray(answer) || answer.length === 0) {
    return "填空题的 answer 应为至少包含一个空位答案的数组";
  }
  const blanks: string[][] = [];
  for (const [index, value] of answer.entries()) {
    const accepted = typeof value === "string" ? [value] : value;
    if (!isTextList(accepted)) {
      return `字段 answer 的第 ${index + 1} 空应填写非空字符串或非空字符串数组`;
    }
    if (accepted.some((text) => /[\r\n]/.test(text.trim()))) {
      return `字段 answer 的第 ${index + 1} 空使用单行输入，答案中间不能包含换行`;
    }
    blanks.push(accepted);
  }
  if (labels === undefined) {
    return { type: "fill_blank", answer: blanks };
  }
  if (!isTextList(labels) || labels.length !== blanks.length) {
    return "字段 labels 应为非空字符串数组，名称数量须与空位数一致";
  }
  return { type: "fill_blank", answer: blanks, labels };
}

function readAnswer(
  item: Record<string, unknown>,
  issues: string[],
): ShortAnswer | Essay | ((Choice | FillBlank) & Feedback) | string {
  const { type, options, answer, labels } = item;
  if (type === undefined || type === "short_answer" || type === "essay") {
    const referenceAnswer = readTextField(item, "referenceAnswer", issues);
    return type === undefined ? { referenceAnswer } : { type, referenceAnswer };
  }
  if (type !== "single_choice" && type !== "multiple_choice" && type !== "fill_blank") {
    return "字段 type 应为 short_answer、essay、single_choice、multiple_choice 或 fill_blank";
  }
  const feedback: Feedback = {};
  if (item.explanation !== undefined) {
    feedback.explanation = readTextField(item, "explanation", issues);
  }
  if (item.referenceAnswer !== undefined) {
    feedback.referenceAnswer = readTextField(item, "referenceAnswer", issues);
  }
  const fields =
    type === "fill_blank" ? readBlanks(answer, labels) : readChoice(type, options, answer);
  return typeof fields === "string" ? fields : { ...fields, ...feedback };
}

function matchQuestion(
  item: unknown,
  number: number,
  sectionLines: ReadonlyMap<string, number | null>,
): QuizQuestion | string {
  if (!isRecord(item)) {
    return "题目应是包含 section、prompt 和对应题型答案的对象";
  }
  const issues: string[] = [];
  const section = readTextField(item, "section", issues);
  const prompt = readTextField(item, "prompt", issues);
  const quote = item.quote === undefined ? undefined : readTextField(item, "quote", issues);
  const answer = readAnswer(item, issues);
  const sectionStartLine = sectionLines.get(section);
  if (section && sectionStartLine === undefined) {
    issues.push(`教材中找不到小节「${section}」，请核对完整标题和编号`);
  } else if (sectionStartLine === null) {
    issues.push(`教材中有多个同名小节「${section}」，无法确定题目归属`);
  }
  if (typeof answer === "string") {
    return [...issues, answer].join("。");
  }
  if (issues.length || typeof sectionStartLine !== "number") {
    return issues.join("。");
  }
  return { number, section, prompt, ...answer, sectionStartLine, ...(quote ? { quote } : {}) };
}

export function parseQuiz(
  text: string,
  sections: readonly { title: string; startLine: number; aliases?: readonly string[] }[],
): QuizQuestion[] {
  const items = readQuestions(text);
  const sectionLines = new Map<string, number | null>();
  for (const { title, startLine, aliases } of sections) {
    // 一页 PDF 可以包含多个小节。标题跨页重复时仍按同名冲突处理。
    for (const name of new Set([title, ...(aliases ?? [])])) {
      sectionLines.set(name, sectionLines.has(name) ? null : startLine);
    }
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
