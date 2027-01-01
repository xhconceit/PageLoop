import {
  type AnswerAction,
  applyPracticeAnswer,
  createPracticeSession,
  openPracticeAt,
  selectPracticePage,
} from "@pageloop/quiz/practice";
import type { Textbook } from "@pageloop/reader";
import { create } from "zustand";
import {
  type ImportedQuiz,
  type LibraryMaterial,
  type QuizCandidate,
  type ReadingNote,
  type ReadingPosition,
  type StudyData,
  sameQuiz,
  type UnopenedMaterial,
} from "./material";
import { isPdfArea, type NoteTarget } from "./pdf-area";
import { currentMaterial, currentNote, recentMaterialId } from "./selectors";
import { emptyMarks, type MarkKind, type TextRange, toggleMark } from "./text-marks";

type BookImport = {
  fileName: string;
  name?: string;
  quiz?: ImportedQuiz | null;
};

function makeNote(
  current: LibraryMaterial,
  target: NoteTarget,
  content: string,
  sectionIndex: number,
): ReadingNote | undefined {
  const base = { sectionIndex, content };
  if (target && "left" in target) {
    if (current.book.format === "PDF" && isPdfArea(target)) {
      return { ...base, range: null, area: target };
    }
    return;
  }
  return { ...base, range: target };
}

function updateDraft(
  drafts: ReadingNote[],
  current: LibraryMaterial,
  section: number,
  target: NoteTarget,
  content: string | null,
) {
  const source = { selectedSectionIndex: section, notes: drafts };
  const previous = currentNote(source, target);
  const original = currentNote({ ...source, notes: current.notes }, target);
  const changed = content !== null && content !== (original?.content ?? "");
  const draft = changed ? makeNote(current, target, content, section) : undefined;
  if (previous?.content === draft?.content) {
    return drafts;
  }
  const remaining = drafts.filter((item) => item !== previous);
  return draft ? [draft, ...remaining] : remaining;
}

type ReadingLocation = Pick<LibraryMaterial, "selectedSectionIndex" | "readingPosition">;
type QuizTarget = number | { entry: UnopenedMaterial; material: LibraryMaterial };

type StudyState = StudyData & {
  currentMaterialId: number | null;
  // 从笔记跳回原文时，暂存本次练习所在的小节和节内位置。
  practiceReturn: ReadingLocation | null;
  // 未确认的笔记只属于本次会话，不进入材料快照或自动保存队列。
  noteDrafts: Record<number, ReadingNote[]>;
  restoreLibrary: (data: StudyData) => void;
  setNoteDraft: (id: number, section: number, target: NoteTarget, content: string | null) => void;
  rememberPosition: (id: number, section: number, position: ReadingPosition) => void;
  attachMaterial: (entry: UnopenedMaterial, material: LibraryMaterial) => void;
  replaceBook: (book: Textbook, options?: BookImport) => number;
  openMaterial: (id: number, source?: "history" | "library") => void;
  removeMaterial: (id: number) => void;
  replaceQuiz: (quiz: QuizCandidate, target?: QuizTarget) => void;
  selectSection: (index: number) => void;
  selectQuestion: (page: number) => void;
  selectPracticeSection: (firstNumber: number) => void;
  jumpToQuestion: (number: number) => void;
  updateDraft: (number: number, draft: string | string[]) => void;
  submitAnswer: (number: number) => void;
  assessAnswer: (number: number, result: "correct" | "incorrect") => void;
  retryAnswer: (number: number) => void;
  cancelRetry: (number: number) => void;
  toggleTextMark: (kind: MarkKind, range: TextRange) => void;
  saveNote: (target: NoteTarget, content: string, sectionIndex?: number) => void;
  editNote: (note: ReadingNote, content: string) => void;
  visitNote: (note: ReadingNote) => void;
  resumePractice: () => void;
};

// 阅读、作答和标注只替换目标资料，顺序仅由显式打开或导入改变。
type ReadingChanges = Partial<
  Pick<LibraryMaterial, "selectedSectionIndex" | "readingPosition" | "practice" | "marks" | "notes">
>;

function updateCurrent(state: StudyState, changes: ReadingChanges) {
  return state.materials.map((item) =>
    item.id === state.currentMaterialId ? { ...item, ...changes } : item,
  );
}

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

function changeQuiz(state: StudyState, candidate: QuizCandidate, target?: QuizTarget) {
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

export const useStudyStore = create<StudyState>()((set, get) => ({
  materials: [],
  currentMaterialId: null,
  nextMaterialId: 1,
  lastRemovedId: null,
  practiceReturn: null,
  noteDrafts: {},
  // 清单和学习记录核验成功后一次替换，旧窗口的临时状态不能跟随相同的资料编号。
  restoreLibrary: ({ materials, nextMaterialId }) =>
    set({
      materials,
      currentMaterialId: recentMaterialId({ materials }),
      nextMaterialId,
      lastRemovedId: null,
      practiceReturn: null,
      noteDrafts: {},
    }),
  setNoteDraft: (id, section, target, content) =>
    set((state) => {
      const current = currentMaterial(state);
      if (!current || current.id !== id || !current.book.sections[section]) {
        return state;
      }
      const drafts = state.noteDrafts[id] ?? [];
      const next = updateDraft(drafts, current, section, target, content);
      if (next === drafts) {
        return state;
      }
      const noteDrafts = { ...state.noteDrafts };
      if (next.length) {
        noteDrafts[id] = next;
      } else {
        delete noteDrafts[id];
      }
      return { noteDrafts };
    }),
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

  // 只替换同一次读库中的原条目。迟到的请求不能恢复已移除的资料或覆盖后来的编辑。
  attachMaterial: (entry, material) =>
    set((state) => {
      const { materials } = state;
      const index = materials.indexOf(entry);
      if (index < 0 || entry.loaded() !== material) {
        return state;
      }
      return { materials: materials.with(index, material) };
    }),
  replaceBook: (book, options) => {
    const id = get().nextMaterialId;
    set(({ materials }) => ({
      currentMaterialId: id,
      nextMaterialId: id + 1,
      practiceReturn: null,
      materials: [
        {
          id,
          book,
          materialName: options?.name?.trim() || book.title,
          bookFileName: options?.fileName ?? "",
          quiz: options?.quiz ?? null,
          selectedSectionIndex: 0,
          practice: createPracticeSession(options?.quiz?.questions, book.sections[0]?.startLine),
          marks: {},
          notes: [],
        },
        ...materials,
      ],
    }));
    return id;
  },
  openMaterial: (id, source = "library") =>
    set((state) => {
      const { materials } = state;
      const index = materials.findIndex((item) => item.id === id);
      const selected = materials[index];
      const promote = source === "library" && index > 0;
      if (!selected || (!promote && id === state.currentMaterialId)) {
        return state;
      }
      return {
        currentMaterialId: id,
        materials: promote ? [selected, ...materials.toSpliced(index, 1)] : materials,
        practiceReturn: id === state.currentMaterialId ? state.practiceReturn : null,
      };
    }),
  removeMaterial: (id) =>
    set((state) => {
      const index = state.materials.findIndex((item) => item.id === id);
      if (index === -1) {
        return state;
      }
      const noteDrafts = { ...state.noteDrafts };
      delete noteDrafts[id];
      return {
        noteDrafts,
        materials: state.materials.toSpliced(index, 1),
        lastRemovedId: id,
        currentMaterialId: id === state.currentMaterialId ? null : state.currentMaterialId,
        practiceReturn: id === state.currentMaterialId ? null : state.practiceReturn,
      };
    }),
  replaceQuiz: (candidate, target) => set((state) => changeQuiz(state, candidate, target)),
  selectSection: (index) => set((state) => changeSection(state, { selectedSectionIndex: index })),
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
  saveNote: (target, content, sectionIndex) =>
    set((state) => {
      const current = currentMaterial(state);
      if (!current) {
        return state;
      }
      const index = sectionIndex ?? current.selectedSectionIndex;
      const previous = currentNote({ notes: current.notes, selectedSectionIndex: index }, target);
      const note = makeNote(current, target, content.trim(), index);
      if (
        !current.book.sections[index] ||
        !note ||
        (!note.area && !note.content) ||
        previous?.content === note.content
      ) {
        return state;
      }
      const notes = [note, ...current.notes.filter((item) => item !== previous)];
      return { materials: updateCurrent(state, { notes }) };
    }),
  editNote: (note, content) =>
    set((state) => {
      const current = currentMaterial(state);
      const value = content.trim();
      // 只接受当前列表中的原笔记，避免过期弹窗误写另一份教材的相同位置。
      if (!current?.notes.includes(note) || (!value && !note.area) || value === note.content) {
        return state;
      }
      const notes = current.notes.map((item) =>
        item === note ? { ...note, content: value } : item,
      );
      return { materials: updateCurrent(state, { notes }) };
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
}));
