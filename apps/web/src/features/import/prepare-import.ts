import { bookExtensions, type Textbook } from "@pageloop/reader";
import { materialLabels } from "../../materials/material-label";
import type { LibraryItem } from "../../state/material";

export type SavedFile<T> = { id: number; materialName: string; name: string } & (
  | { source: T }
  | { load: () => Promise<T> }
);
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

export function savedFiles(materials: LibraryItem[]) {
  const labelFor = materialLabels(materials);
  const savedBooks: SavedFile<Textbook>[] = [];
  const savedQuizzes: SavedFile<string>[] = [];
  for (const material of materials) {
    const { id, bookFileName } = material;
    const materialName = labelFor(material);
    if (!material.book) {
      savedBooks.push({ id, materialName, name: bookFileName, load: material.loadBook });
      if (material.quiz) {
        savedQuizzes.push({
          id,
          materialName,
          name: material.quiz.fileName,
          load: material.quiz.load,
        });
      }
      continue;
    }
    savedBooks.push({
      id,
      materialName,
      name: bookFileName || material.book.title,
      source: material.book,
    });
    if (material.quiz?.source) {
      savedQuizzes.push({
        id,
        materialName,
        name: material.quiz.fileName,
        source: material.quiz.source,
      });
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

export function importErrorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : "导入失败，请重新选择文件。";
}
