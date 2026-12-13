import { hasDraft, isFinished, type practiceSummary } from "../practice/practice-session";
import { activeQuestion, type LibraryMaterial } from "../reader/reader-store";

export function practiceTarget(
  material: LibraryMaterial,
  summary: ReturnType<typeof practiceSummary>,
) {
  const questions = material.quiz?.questions;
  const first = questions?.[0];
  if (!questions || !first) {
    return;
  }
  if (summary.finished) {
    return { number: first.number, label: "回顾练习" };
  }

  // 同类题目优先接着当前题，其余按题库原顺序查找。
  const { answers } = material.practice;
  const current = activeQuestion(material);
  const candidates = current ? [current, ...questions] : questions;
  const draft = candidates.find(({ number }) => hasDraft(answers[number]));
  if (draft) {
    return { number: draft.number, label: `继续第 ${draft.number} 题` };
  }
  const mistake = candidates.find(({ number }) => answers[number]?.result === "incorrect");
  if (mistake) {
    return { number: mistake.number, label: `回到第 ${mistake.number} 题` };
  }
  const waiting = candidates.find(({ number }) => {
    const answer = answers[number];
    return answer?.submitted != null && answer.result === null;
  });
  const target = waiting ?? candidates.find(({ number }) => !isFinished(answers[number])) ?? first;
  return {
    number: target.number,
    label: !summary.completed && target === first ? "进入练习" : `继续第 ${target.number} 题`,
  };
}
