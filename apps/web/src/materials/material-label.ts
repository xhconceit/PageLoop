import { type QuizQuestion, questionTypeLabel } from "@pageloop/quiz";
import type { Textbook } from "@pageloop/reader";
import type { LibraryMaterial } from "../state/material";

type NamedMaterial = Pick<LibraryMaterial, "id" | "materialName">;

// 对整份资料库判重，搜索、排序或只列出有题库的资料时，编号保持一致。
export function materialLabels(materials: NamedMaterial[]) {
  const names = new Set<string>();
  const duplicates = new Set<string>();
  for (const { materialName } of materials) {
    if (names.has(materialName)) {
      duplicates.add(materialName);
    }
    names.add(materialName);
  }

  return ({ id, materialName }: NamedMaterial) =>
    duplicates.has(materialName) ? `#${id} · ${materialName}` : materialName;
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
