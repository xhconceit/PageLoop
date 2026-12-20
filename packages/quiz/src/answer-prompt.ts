import { type QuizQuestion, questionTypeLabel } from "./index";
import { isReviewing, type PracticeAnswer } from "./practice-session";

export function answerPromptData(
  question: QuizQuestion,
  answer: PracticeAnswer | undefined,
  view: "practice" | "mistake" = "practice",
) {
  const submitted = view === "mistake" || isReviewing(answer);
  const value = submitted ? answer?.submitted : answer?.draft;
  const data = {
    章节: question.section,
    题型: questionTypeLabel(question),
    题目: question.prompt,
    选项: "options" in question ? question.options : undefined,
    空位:
      question.type === "fill_blank"
        ? question.answer.map((_, index) => question.labels?.[index] ?? `第 ${index + 1} 空`)
        : undefined,
    我的作答: value?.length ? value : "尚未作答",
    // 只在对照阶段显示原文摘录、答案和解析。重答时不能带出上轮记录。
    ...(submitted && {
      原文摘录: question.quote,
      参考答案: question.referenceAnswer,
      正确答案: "answer" in question ? question.answer : undefined,
      解析: "explanation" in question ? question.explanation : undefined,
    }),
  };

  const task = submitted ? "讲解" : "提示";
  return { task, data };
}
