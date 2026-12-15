import { parseQuiz, type QuizQuestion, questionTypeLabel } from "@pageloop/quiz";
import { bookExtensions, type Textbook } from "@pageloop/reader";

import { materialLabels } from "../library/material-label";
import type { LibraryMaterial } from "../reader/reader-store";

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

export type ImportSource = { book: Textbook; quiz: string };
export type ImportFiles = { [K in ImportKind]: FileChoice<ImportSource[K]> | null };

export function savedFiles(materials: LibraryMaterial[]) {
  const labelFor = materialLabels(materials);
  const savedBooks: SavedFile<Textbook>[] = [];
  const savedQuizzes: SavedFile<string>[] = [];
  for (const material of materials) {
    const { id, bookFileName, book, quiz } = material;
    const materialName = labelFor(material);
    savedBooks.push({ id, materialName, name: bookFileName || book.title, source: book });
    if (quiz?.source) {
      savedQuizzes.push({ id, materialName, name: quiz.fileName, source: quiz.source });
    }
  }
  return { savedBooks, savedQuizzes };
}

export function classifyFiles(files: File[]) {
  const selection: Partial<ImportFiles> = {};
  for (const file of files) {
    const name = file.name.toLowerCase();
    let kind: ImportKind;
    if (bookExtensions.some((extension) => name.endsWith(extension))) {
      kind = "book";
    } else if (name.endsWith(".json")) {
      kind = "quiz";
    } else {
      throw new Error(`无法使用「${file.name}」。教材支持 PDF、DOCX、EPUB、TXT，题库支持 JSON。`);
    }
    if (selection[kind]) {
      throw new Error(`一次只能放入一份${kind === "book" ? "教材" : "题库"}，请重新选择。`);
    }
    selection[kind] = file;
  }
  return selection;
}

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

export function independentSummary(questions: QuizQuestion[]) {
  const count = questions.filter((question) => question.sectionStartLine === null).length;
  if (!count) {
    return null;
  }
  const linked = questions.length - count;
  const prefix = linked ? `${linked} 题已关联教材，` : "";
  return { count, description: `${prefix}${count} 题按题库章节独立练习。` };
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

export async function readQuiz(
  file: FileChoice<string>,
  book: Textbook,
  signal?: AbortSignal,
  mode: "auto" | "strict" = "auto",
): Promise<ImportedQuiz> {
  if (!file.name.toLowerCase().endsWith(".json")) {
    throw new Error("请选择扩展名为 .json 的题库文件。");
  }
  // 文件可能在首次导入后被修改或删除，复用时按快照重新匹配目标教材。
  const source = "source" in file ? file.source : await decodeQuiz(file);
  signal?.throwIfAborted();
  return { fileName: file.name, questions: parseQuiz(source, book.sections, mode), source };
}
