import { activePractice, hasAnswerDraft } from "./practice-progress.js";
import { getActiveQuiz, getMaterialQuizzes, getQuizSummary } from "./store.js";

// 选题库与选题遵循相同顺序，同优先级先恢复当前题库、当前题。
function preferredQuiz(material, summary) {
  const active = getActiveQuiz(material);
  if (summary.quizCount < 2 || summary.finished) {
    return active;
  }
  const priority = ["hasDraft", "pendingEval", "mistakes"].find((key) => summary[key]);
  const matches = (quiz) => {
    const stats = getQuizSummary(quiz);
    return priority ? stats[priority] : !stats.finished;
  };
  if (matches(active)) {
    return active;
  }
  return getMaterialQuizzes(material).find((quiz) => quiz !== active && matches(quiz)) ?? active;
}

export function targetQuestion(material, summary, chosenQuiz) {
  const quiz = chosenQuiz ?? preferredQuiz(material, summary);
  const first = quiz?.questions[0]?.number;
  if (!first) {
    return null;
  }
  if (summary.finished) {
    return { quiz, number: first, label: "回顾练习" };
  }

  const current = quiz.id === material.activeQuizId ? activePractice(material).question : null;
  const findNumber = (matches) => {
    const test = (question) => matches(quiz.answers[question.number]);
    return current && test(current) ? current.number : quiz.questions.find(test)?.number;
  };
  const draft = findNumber(hasAnswerDraft);
  if (draft) {
    return { quiz, number: draft, label: `继续第 ${draft} 题` };
  }
  const pending = findNumber((answer) => answer?.result === "pending_eval");
  if (pending) {
    return { quiz, number: pending, label: `自评第 ${pending} 题` };
  }
  const mistake = findNumber((answer) => answer?.result === "wrong");
  if (mistake) {
    return { quiz, number: mistake, label: `回到第 ${mistake} 题` };
  }
  const number = findNumber((answer) => answer?.result !== "correct") ?? first;
  const start = !summary.completed && number === first;
  return { quiz, number, label: start ? "进入练习" : `继续第 ${number} 题` };
}
