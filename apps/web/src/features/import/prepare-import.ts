import { parseQuiz, type QuizQuestion } from "@pageloop/quiz";
import { parseTextbook, type Textbook } from "@pageloop/reader";

export type ImportedQuiz = { fileName: string; questions: QuizQuestion[] };

export const formats = {
  book: { name: "教材", extension: ".txt", mime: "text/plain", label: "导入教材 TXT" },
  quiz: { name: "题库", extension: ".json", mime: "application/json", label: "导入题库 JSON" },
};

export type ImportKind = keyof typeof formats;

export function importErrorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : "导入失败，请重新选择文件。";
}

async function readImportFile(file: File, kind: ImportKind): Promise<string> {
  const { name, extension } = formats[kind];
  if (!file.name.toLowerCase().endsWith(extension)) {
    throw new Error(`请选择扩展名为 ${extension} 的${name}文件。`);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    throw new Error(`无法读取${name}，请确认文件为 UTF-8 编码的文本后重试。`);
  }
}

export async function readBook(file: File): Promise<Textbook> {
  const text = await readImportFile(file, "book");
  return parseTextbook(text, file.name.slice(0, -4) || "未命名教材");
}

export async function readQuiz(file: File, book: Textbook): Promise<ImportedQuiz> {
  const text = await readImportFile(file, "quiz");
  return { fileName: file.name, questions: parseQuiz(text, book.sections) };
}
