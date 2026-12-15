import type { QuestionSection } from "@pageloop/quiz";
import type { Textbook } from "@pageloop/reader";
import { create } from "zustand";
import type { ImportedQuiz } from "../import/prepare-import";
import {
  currentGroup,
  inGroup,
  questionInProgress,
  questionsInSection,
  sectionPage,
} from "../practice/practice-navigation";
import {
  type AnswerAction,
  createPracticeSession,
  type PracticeSession,
  updateAnswer,
} from "../practice/practice-session";
import { isPdfArea, type NoteTarget, type PdfArea, targetKey } from "./pdf-area";
import { type MarkKind, type TextMarks, type TextRange, toggleMark } from "./text-marks";

type BookImport = {
  fileName: string;
  name?: string;
  quiz?: ImportedQuiz | null;
};

export type ReadingNote = {
  sectionIndex: number;
  content: string;
} & ({ range: TextRange | null; area?: never } | { range: null; area: PdfArea });

export type LibraryMaterial = {
  id: number;
  materialName: string;
  bookFileName: string;
  book: Textbook;
  quiz: ImportedQuiz | null;
  selectedSectionIndex: number;
  practice: PracticeSession;
  marks: Record<number, TextMarks>;
  notes: ReadingNote[];
};

export const emptyMarks: TextMarks = { highlight: [], underline: [] };

export function activeQuestion({ book, quiz, selectedSectionIndex, practice }: LibraryMaterial) {
  const line = book.sections[selectedSectionIndex]?.startLine;
  if (!quiz || line === undefined) {
    return;
  }
  return questionInProgress(quiz.questions, line, practice.pages, practice.independent);
}

export function sourceLabel(book: Textbook, index: number) {
  if (book.format === "PDF") {
    return `第 ${index + 1} 页`;
  }
  if (book.format === "DOCX" || book.format === "EPUB") {
    return `第 ${index + 1} 节`;
  }
  return `第 ${book.sections[index]?.startLine} 行`;
}

export type NoteSource = Pick<LibraryMaterial, "notes" | "selectedSectionIndex">;

export function noteKey(note: ReadingNote) {
  return `${note.sectionIndex}-${targetKey(note.area ?? note.range)}`;
}

export function currentNote(material: NoteSource, target: NoteTarget) {
  const key = targetKey(target);
  return material.notes.find(
    (note) =>
      note.sectionIndex === material.selectedSectionIndex &&
      targetKey(note.area ?? note.range) === key,
  );
}

function makeNote(
  current: LibraryMaterial,
  target: NoteTarget,
  content: string,
): ReadingNote | undefined {
  const base = { sectionIndex: current.selectedSectionIndex, content: content.trim() };
  if (target && "left" in target) {
    if (current.book.format === "PDF" && isPdfArea(target)) {
      return { ...base, range: null, area: target };
    }
    return;
  }
  if (base.content) {
    return { ...base, range: target };
  }
}

type ReaderState = {
  // 按最近打开顺序排列，首项即当前阅读的资料。
  materials: LibraryMaterial[];
  // 删除和重启后也不复用编号，避免旧的异步导入结果写入新教材。
  nextMaterialId: number;
  // 只有确认移除的动作才改变此编号，供保存队列区分主动移除和清单缺项。
  lastRemovedId: number | null;
  // 从笔记跳回原文时，暂存本次练习所在的小节。
  practiceReturnIndex: number | null;
  replaceBook: (book: Textbook, options?: BookImport) => void;
  openMaterial: (id: number) => void;
  removeMaterial: (id: number) => void;
  replaceQuiz: (quiz: ImportedQuiz, materialId?: number) => void;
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
  saveNote: (target: NoteTarget, content: string) => void;
  editNote: (note: ReadingNote, content: string) => void;
  visitNote: (note: ReadingNote) => void;
  resumePractice: () => void;
};

function changeSection(
  state: ReaderState,
  index: number,
  practiceReturnIndex: number | null = null,
) {
  const [current, ...others] = state.materials;
  if (!current?.book.sections[index]) {
    return state;
  }
  if (index === current.selectedSectionIndex) {
    return practiceReturnIndex === state.practiceReturnIndex ? state : { practiceReturnIndex };
  }
  return {
    materials: [{ ...current, selectedSectionIndex: index }, ...others],
    practiceReturnIndex,
  };
}

function changeAnswer(number: number, action: AnswerAction) {
  return (state: ReaderState) => {
    const [current, ...others] = state.materials;
    const section = current?.book.sections[current.selectedSectionIndex];
    const question = current?.quiz?.questions.find((item) => item.number === number);
    if (
      !current ||
      !section ||
      !question ||
      !inGroup(question, currentGroup(section.startLine, current.practice.independent))
    ) {
      return state;
    }
    const { practice } = current;
    const previous = practice.answers[number];
    const next = updateAnswer(question, previous, action);
    if (!next || next === previous) {
      return state;
    }
    const answers = { ...practice.answers, [number]: next };
    return {
      materials: [{ ...current, practice: { ...practice, answers } }, ...others],
      practiceReturnIndex: null,
    };
  };
}

function setPracticePage(
  practice: PracticeSession,
  group: QuestionSection,
  page: number,
): PracticeSession {
  const { independent } = practice;
  if (group.sectionStartLine === null) {
    if (!independent) {
      return practice;
    }
    return {
      ...practice,
      independent: {
        activeGroup: group.groupNumber,
        pages: { ...independent.pages, [group.groupNumber]: page },
      },
    };
  }
  const pages = { ...practice.pages, [group.sectionStartLine]: page };
  if (independent?.activeGroup != null) {
    return { ...practice, pages, independent: { ...independent, activeGroup: null } };
  }
  return { ...practice, pages };
}

// 跳到某题时按原题号定位。从章节选择器进入时回到上次练习的题目。
function openPractice(number: number, destination: "question" | "section") {
  return (state: ReaderState) => {
    const [current, ...others] = state.materials;
    const target = current?.quiz?.questions.find((item) => item.number === number);
    if (!current?.quiz || !target) {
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
    const page =
      destination === "section"
        ? sectionPage(current.practice, target)
        : questionsInSection(current.quiz.questions, target).indexOf(target) + 1;
    const practice = setPracticePage(current.practice, target, page);
    return {
      materials: [{ ...current, selectedSectionIndex: index, practice }, ...others],
      practiceReturnIndex: null,
    };
  };
}

export function sameQuiz(current: ImportedQuiz | null, next: ImportedQuiz) {
  // 比较解析后的完整题目，包含各题型的选项、答案、填空标签和解析。
  return (
    current?.fileName === next.fileName &&
    JSON.stringify(current.questions) === JSON.stringify(next.questions)
  );
}

export const useReaderStore = create<ReaderState>()((set) => ({
  materials: [],
  nextMaterialId: 1,
  lastRemovedId: null,
  practiceReturnIndex: null,

  replaceBook: (book, options) =>
    set(({ materials, nextMaterialId }) => ({
      nextMaterialId: nextMaterialId + 1,
      practiceReturnIndex: null,
      materials: [
        {
          id: nextMaterialId,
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
    })),
  openMaterial: (id) =>
    set((state) => {
      const { materials } = state;
      const index = materials.findIndex((item) => item.id === id);
      const selected = materials[index];
      if (!selected || index === 0) {
        return state;
      }
      return {
        materials: [selected, ...materials.slice(0, index), ...materials.slice(index + 1)],
        practiceReturnIndex: null,
      };
    }),
  removeMaterial: (id) =>
    set((state) => {
      const index = state.materials.findIndex((item) => item.id === id);
      if (index === -1) {
        return state;
      }
      return {
        materials: state.materials.toSpliced(index, 1),
        lastRemovedId: id,
        practiceReturnIndex: index === 0 ? null : state.practiceReturnIndex,
      };
    }),
  replaceQuiz: (quiz, materialId) =>
    set((state) => {
      // 预览其他资料时只更新所选教材，保留最近学习的顺序和进度。
      const index =
        materialId === undefined ? 0 : state.materials.findIndex((item) => item.id === materialId);
      const selected = state.materials[index];
      if (!selected || sameQuiz(selected.quiz, quiz)) {
        return state;
      }
      return {
        materials: state.materials.with(index, {
          ...selected,
          quiz,
          practice: createPracticeSession(
            quiz.questions,
            selected.book.sections[selected.selectedSectionIndex]?.startLine,
          ),
        }),
        practiceReturnIndex: index === 0 ? null : state.practiceReturnIndex,
      };
    }),
  selectSection: (index) => set((state) => changeSection(state, index)),
  jumpToQuestion: (number) => set(openPractice(number, "question")),
  selectPracticeSection: (firstNumber) => set(openPractice(firstNumber, "section")),
  selectQuestion: (page) =>
    set((state) => {
      const [current, ...others] = state.materials;
      const section = current?.book.sections[current.selectedSectionIndex];
      if (!current?.quiz || !section) {
        return state;
      }
      const { practice } = current;
      const group = currentGroup(section.startLine, practice.independent);
      const questions = questionsInSection(current.quiz.questions, group);
      if (
        !questions[page - 1] ||
        (sectionPage(practice, group) === page && state.practiceReturnIndex === null)
      ) {
        return state;
      }
      const next = setPracticePage(practice, group, page);
      return {
        materials: [{ ...current, practice: next }, ...others],
        practiceReturnIndex: null,
      };
    }),
  updateDraft: (number, draft) => set(changeAnswer(number, { type: "edit", draft })),
  submitAnswer: (number) => set(changeAnswer(number, { type: "submit" })),
  assessAnswer: (number, result) => set(changeAnswer(number, { type: "assess", result })),
  retryAnswer: (number) => set(changeAnswer(number, { type: "retry" })),
  cancelRetry: (number) => set(changeAnswer(number, { type: "cancel" })),
  toggleTextMark: (kind, range) =>
    set((state) => {
      const [current, ...others] = state.materials;
      if (!current) {
        return state;
      }
      const index = current.selectedSectionIndex;
      const next = toggleMark(current.marks[index] ?? emptyMarks, kind, range);
      const marks = { ...current.marks, [index]: next };
      return { materials: [{ ...current, marks }, ...others] };
    }),
  saveNote: (target, content) =>
    set((state) => {
      const [current, ...others] = state.materials;
      if (!current) {
        return state;
      }
      const previous = currentNote(current, target);
      const note = makeNote(current, target, content);
      if (!note || previous?.content === note.content) {
        return state;
      }
      const notes = [note, ...current.notes.filter((item) => item !== previous)];
      return { materials: [{ ...current, notes }, ...others] };
    }),
  editNote: (note, content) =>
    set((state) => {
      const [current, ...others] = state.materials;
      const value = content.trim();
      // 只接受当前列表中的原笔记，避免过期弹窗误写另一份教材的相同位置。
      if (!current?.notes.includes(note) || (!value && !note.area) || value === note.content) {
        return state;
      }
      const notes = current.notes.map((item) =>
        item === note ? { ...note, content: value } : item,
      );
      return { materials: [{ ...current, notes }, ...others] };
    }),
  visitNote: (note) =>
    set((state) => {
      const current = state.materials[0];
      if (!current?.notes.includes(note) || current.selectedSectionIndex === note.sectionIndex) {
        return state;
      }
      const index = current.selectedSectionIndex;
      const section = current.book.sections[index];
      const hasQuestions =
        current.practice.independent?.activeGroup == null &&
        current.quiz?.questions.some((q) => q.sectionStartLine === section?.startLine);
      const origin = state.practiceReturnIndex ?? (hasQuestions ? index : null);
      return changeSection(state, note.sectionIndex, origin);
    }),
  resumePractice: () =>
    set((state) =>
      state.practiceReturnIndex === null ? state : changeSection(state, state.practiceReturnIndex),
    ),
}));
