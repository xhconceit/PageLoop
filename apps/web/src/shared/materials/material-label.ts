import type { QuizQuestion } from "@pageloop/quiz";
import { questionIndex } from "@pageloop/quiz/practice";
import type { Textbook } from "@pageloop/reader";
import type { CatalogInfo, LibraryItem, LibraryMaterial } from "../../data/state/material";
import { activeQuestion } from "../../data/state/selectors";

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

export function bookLength(book: Textbook | CatalogInfo) {
  const count = "sections" in book ? book.sections.length : book.sectionCount;
  return `${count} ${book.format === "PDF" ? "页" : "个小节"}`;
}

export function bookDescription(book: Textbook | CatalogInfo) {
  return `${book.format ?? "TXT"} 教材 · ${bookLength(book)}`;
}

export function quizTypeNames(questions: readonly QuizQuestion[]) {
  return questionIndex(questions).questionTypes;
}

export function independentSummary(questions: readonly QuizQuestion[]) {
  const { independentCount } = questionIndex(questions);
  return independentDescription(independentCount, questions.length);
}

export function independentDescription(count: number, total: number) {
  if (!count) {
    return null;
  }
  const linked = total - count;
  const prefix = linked ? `${linked} 题已关联教材，` : "";
  return { count, description: `${prefix}${count} 题按题库章节独立练习。` };
}

export function catalogInfo(item: LibraryItem): CatalogInfo {
  if (!item.book) {
    return item.info;
  }
  const { book, selectedSectionIndex, quiz } = item;
  const index = quiz && questionIndex(quiz.questions);
  return {
    title: book.title,
    author: book.author ?? "",
    format: book.format ?? "TXT",
    sectionCount: book.sections.length,
    sectionTitle: book.sections[selectedSectionIndex]?.title ?? "",
    questionCount: quiz?.questions.length ?? 0,
    questionTypes: index?.questionTypes ?? "",
    independentCount: index?.independentCount ?? 0,
    currentQuestion: activeQuestion(item)?.number ?? 0,
  };
}
