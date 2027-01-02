import { resumePracticeTarget } from "@pageloop/quiz/practice";
import type { CatalogEntry } from "./catalog/catalog-entries";

export function practiceTarget({ material, book, progress }: CatalogEntry) {
  const target = resumePracticeTarget(
    book.questionCount,
    material.practice.answers,
    book.currentQuestion,
    progress,
  );
  if (!target) {
    return;
  }
  const { number, intent } = target;
  const labels = {
    start: "进入练习",
    review: "回顾练习",
    continue: `继续第 ${number} 题`,
    mistake: `回到第 ${number} 题`,
  };
  return { number, label: labels[intent] };
}
