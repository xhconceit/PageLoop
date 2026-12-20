import { type practiceSummary, resumePracticeTarget } from "@pageloop/quiz/practice";
import type { LibraryMaterial } from "../../state/material";
import { activeQuestion } from "../../state/selectors";

export function practiceTarget(
  material: LibraryMaterial,
  summary: ReturnType<typeof practiceSummary>,
) {
  const questions = material.quiz?.questions;
  if (!questions) {
    return;
  }
  const target = resumePracticeTarget(
    questions,
    material.practice.answers,
    activeQuestion(material),
    summary,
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
