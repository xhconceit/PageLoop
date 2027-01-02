import type { QuizQuestion } from "@pageloop/quiz";
import { answerPromptData, type PracticeAnswer } from "@pageloop/quiz/practice";
import instructions from "../../../../../examples/PageLoop-AI答题提示词.txt?raw";

export function answerPrompt(
  question: QuizQuestion,
  answer: PracticeAnswer | undefined,
  view: "practice" | "mistake" = "practice",
) {
  const { task, data } = answerPromptData(question, answer, view);
  return `本次任务为「${task}」。\n\n${JSON.stringify(data, null, 2)}\n\n${instructions.trim()}`;
}
