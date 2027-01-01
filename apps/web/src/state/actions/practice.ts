import {
  type AnswerAction,
  applyPracticeAnswer,
  openPracticeAt,
  selectPracticePage,
} from "@pageloop/quiz/practice";
import { currentMaterial } from "../selectors";
import type { PracticeActions, StudySlice, StudyState } from "../study-types";
import { updateCurrent } from "./update-current";

function changeAnswer(number: number, action: AnswerAction) {
  return (state: StudyState) => {
    const current = currentMaterial(state);
    const section = current?.book.sections[current.selectedSectionIndex];
    if (!current?.quiz || !section) {
      return state;
    }
    const practice = applyPracticeAnswer(
      current.practice,
      current.quiz.questions,
      section.startLine,
      number,
      action,
    );
    if (practice === current.practice) {
      return state;
    }
    return {
      materials: updateCurrent(state, { practice }),
      practiceReturn: null,
    };
  };
}

function openPractice(number: number, destination: "question" | "section") {
  return (state: StudyState) => {
    const current = currentMaterial(state);
    if (!current?.quiz) {
      return state;
    }
    const target = openPracticeAt(current.practice, current.quiz.questions, number, destination);
    if (!target) {
      return state;
    }
    const index =
      target.sectionStartLine === null
        ? current.selectedSectionIndex
        : current.book.sections.findIndex(
            (section) => section.startLine === target.sectionStartLine,
          );
    if (index < 0) {
      return state;
    }
    return {
      materials: updateCurrent(state, {
        selectedSectionIndex: index,
        readingPosition:
          current.selectedSectionIndex === index ? current.readingPosition : undefined,
        practice: target.practice,
      }),
      practiceReturn: null,
    };
  };
}

export const createPracticeActions: StudySlice<PracticeActions> = (set) => ({
  jumpToQuestion: (number) => set(openPractice(number, "question")),
  selectPracticeSection: (firstNumber) => set(openPractice(firstNumber, "section")),
  selectQuestion: (page) =>
    set((state) => {
      const current = currentMaterial(state);
      const section = current?.book.sections[current.selectedSectionIndex];
      if (!current?.quiz || !section) {
        return state;
      }
      const target = selectPracticePage(
        current.practice,
        current.quiz.questions,
        section.startLine,
        page,
      );
      if (!target || (!target.changed && state.practiceReturn === null)) {
        return state;
      }
      return {
        materials: updateCurrent(state, { practice: target.practice }),
        practiceReturn: null,
      };
    }),
  updateDraft: (number, draft) => set(changeAnswer(number, { type: "edit", draft })),
  submitAnswer: (number) => set(changeAnswer(number, { type: "submit" })),
  assessAnswer: (number, result) => set(changeAnswer(number, { type: "assess", result })),
  retryAnswer: (number) => set(changeAnswer(number, { type: "retry" })),
  cancelRetry: (number) => set(changeAnswer(number, { type: "cancel" })),
});
