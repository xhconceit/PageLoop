import { createPracticeSession } from "@pageloop/quiz/practice";
import { type QuizCandidate, sameQuiz } from "../material";
import type { QuizTarget, StudyState } from "../study-types";

export function changeQuiz(state: StudyState, candidate: QuizCandidate, target?: QuizTarget) {
  // 未打开的资料只在提交时使用核对结果，且必须仍是原清单条目。
  const index =
    typeof target === "object"
      ? state.materials.indexOf(target.entry)
      : state.materials.findIndex((item) => item.id === (target ?? state.currentMaterialId));
  const selected = typeof target === "object" ? target.material : state.materials[index];
  if (!selected?.book || selected.id !== state.materials[index]?.id) {
    return state;
  }
  // 弹窗已经比较过新旧题目。只有原题库仍是核对时的那一份，确认才有效。
  const confirmed = "previous" in candidate;
  if (confirmed ? candidate.previous !== selected.quiz : sameQuiz(selected.quiz, candidate)) {
    return state;
  }
  const quiz = confirmed ? candidate.next : candidate;
  const section = selected.book.sections[selected.selectedSectionIndex];
  return {
    materials: state.materials.with(index, {
      ...selected,
      quiz,
      practice: createPracticeSession(quiz.questions, section?.startLine),
    }),
    practiceReturn: selected.id === state.currentMaterialId ? null : state.practiceReturn,
  };
}
