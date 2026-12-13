import { parseQuiz, type QuizQuestion, questionTypeLabel } from "@pageloop/quiz";
import { bookExtensions, type Textbook } from "@pageloop/reader";

export { parseBookFile as readBook } from "@pageloop/reader";

export type ImportedQuiz = { fileName: string; questions: QuizQuestion[]; source?: string };

export type SavedFile<T> = { id: number; materialName: string; name: string; source: T };
export type FileChoice<T> = File | SavedFile<T>;

export const fileAccept = {
  book: [
    ...bookExtensions,
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/epub+zip",
    "text/plain",
  ].join(","),
  quiz: ".json,application/json",
};

export type ImportKind = keyof typeof fileAccept;

export function bookLength(book: Textbook) {
  return `${book.sections.length} ${book.format === "PDF" ? "页" : "个小节"}`;
}

export function bookDescription(book: Textbook) {
  return `${book.format ?? "TXT"} 教材 · ${bookLength(book)}`;
}

export function quizTypeNames(questions: QuizQuestion[]) {
  const types = new Set(
    questions.map((question) => questionTypeLabel(question).replace(/题$/, "")),
  );
  return [...types].join(" / ");
}

export function importErrorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : "导入失败，请重新选择文件。";
}

async function decodeQuiz(file: File) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    throw new Error("无法读取题库，请确认文件为 UTF-8 编码的文本后重试。");
  }
}

export async function readQuiz(file: FileChoice<string>, book: Textbook): Promise<ImportedQuiz> {
  if (!file.name.toLowerCase().endsWith(".json")) {
    throw new Error("请选择扩展名为 .json 的题库文件。");
  }
  // 文件可能在首次导入后被修改或删除，复用时按快照重新匹配目标教材。
  const source = "source" in file ? file.source : await decodeQuiz(file);
  return { fileName: file.name, questions: parseQuiz(source, book.sections), source };
}
