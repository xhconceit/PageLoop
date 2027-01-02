import type { QuizQuestion } from "@pageloop/quiz";
import { answerPromptData, type PracticeAnswer } from "@pageloop/quiz/practice";
import quizInstructions from "../../../../../examples/PageLoop-AI出题提示词.txt?raw";
import answerInstructions from "../../../../../examples/PageLoop-AI答题提示词.txt?raw";

export type AiPrompt = {
  title: string;
  description: string;
  getContent: () => string;
};

export const quizPrompt: AiPrompt = {
  title: "AI 出题提示词",
  description:
    "把提示词和教材一起发给 AI，将返回的 JSON 保存为 .json 文件，再作为配套题库导入。提示词不含你的教材。",
  getContent: () => quizInstructions.trim(),
};

export function answerPrompt(
  question: QuizQuestion,
  answer: PracticeAnswer | undefined,
  view: "practice" | "mistake" = "practice",
): AiPrompt {
  return {
    title: "AI 答题提示词",
    description:
      "提交前请 AI 给提示，提交后请它讲解。复制前请核对题目和作答，PageLoop 不会自动发送内容。",
    getContent() {
      const { task, data } = answerPromptData(question, answer, view);
      return `本次任务为「${task}」。\n\n${JSON.stringify(data, null, 2)}\n\n${answerInstructions.trim()}`;
    },
  };
}
