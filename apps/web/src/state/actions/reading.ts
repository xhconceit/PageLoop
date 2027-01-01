import { currentMaterial } from "../selectors";
import type { ReadingActions, ReadingLocation, StudySlice, StudyState } from "../study-types";
import { emptyMarks, toggleMark } from "../text-marks";
import { updateCurrent } from "./update-current";

function changeSection(
  state: StudyState,
  { selectedSectionIndex: index, readingPosition }: ReadingLocation,
  practiceReturn: ReadingLocation | null = null,
) {
  const current = currentMaterial(state);
  if (!current?.book.sections[index]) {
    return state;
  }
  if (index === current.selectedSectionIndex) {
    return practiceReturn === state.practiceReturn ? state : { practiceReturn };
  }
  return {
    materials: updateCurrent(state, { selectedSectionIndex: index, readingPosition }),
    practiceReturn,
  };
}

export const createReadingActions: StudySlice<ReadingActions> = (set) => ({
  selectSection: (index) => set((state) => changeSection(state, { selectedSectionIndex: index })),
  rememberPosition: (id, section, position) =>
    set((state) => {
      const current = currentMaterial(state);
      if (!current || current.id !== id || current.selectedSectionIndex !== section) {
        return state;
      }
      const { top, left } = position;
      const previous = current.readingPosition;
      if ((previous?.top ?? 0) === top && (previous?.left ?? 0) === left) {
        return state;
      }
      const readingPosition = top || left ? position : undefined;
      return { materials: updateCurrent(state, { readingPosition }) };
    }),
  toggleTextMark: (kind, range) =>
    set((state) => {
      const current = currentMaterial(state);
      if (!current) {
        return state;
      }
      const index = current.selectedSectionIndex;
      const next = toggleMark(current.marks[index] ?? emptyMarks, kind, range);
      const marks = { ...current.marks, [index]: next };
      return { materials: updateCurrent(state, { marks }) };
    }),
  visitNote: (note) =>
    set((state) => {
      const current = currentMaterial(state);
      if (!current?.notes.includes(note) || current.selectedSectionIndex === note.sectionIndex) {
        return state;
      }
      const index = current.selectedSectionIndex;
      const section = current.book.sections[index];
      const hasQuestions =
        current.practice.independent?.activeGroup == null &&
        current.quiz?.questions.some((q) => q.sectionStartLine === section?.startLine);
      const origin =
        state.practiceReturn ??
        (hasQuestions
          ? { selectedSectionIndex: index, readingPosition: current.readingPosition }
          : null);
      return changeSection(state, { selectedSectionIndex: note.sectionIndex }, origin);
    }),
  resumePractice: () =>
    set((state) =>
      state.practiceReturn === null ? state : changeSection(state, state.practiceReturn),
    ),
});
