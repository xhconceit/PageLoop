import type { Textbook } from "@pageloop/reader";
import type { StateCreator } from "zustand";
import type {
  ImportedQuiz,
  LibraryMaterial,
  QuizCandidate,
  ReadingNote,
  ReadingPosition,
  StudyData,
  UnopenedMaterial,
} from "./material";
import type { NoteTarget } from "./pdf-area";
import type { MarkKind, TextRange } from "./text-marks";

type BookImport = {
  fileName: string;
  name?: string;
  quiz?: ImportedQuiz | null;
};

export type ReadingLocation = Pick<LibraryMaterial, "selectedSectionIndex" | "readingPosition">;
export type QuizTarget = number | { entry: UnopenedMaterial; material: LibraryMaterial };

export type MaterialActions = {
  restoreLibrary: (data: StudyData) => void;
  attachMaterial: (entry: UnopenedMaterial, material: LibraryMaterial) => void;
  replaceBook: (book: Textbook, options?: BookImport) => number;
  openMaterial: (id: number, source?: "history" | "library") => void;
  removeMaterial: (id: number) => void;
  replaceQuiz: (quiz: QuizCandidate, target?: QuizTarget) => void;
};

export type ReadingActions = {
  selectSection: (index: number) => void;
  rememberPosition: (id: number, section: number, position: ReadingPosition) => void;
  toggleTextMark: (kind: MarkKind, range: TextRange) => void;
  visitNote: (note: ReadingNote) => void;
  resumePractice: () => void;
};

export type PracticeActions = {
  selectQuestion: (page: number) => void;
  selectPracticeSection: (firstNumber: number) => void;
  jumpToQuestion: (number: number) => void;
  updateDraft: (number: number, draft: string | string[]) => void;
  submitAnswer: (number: number) => void;
  assessAnswer: (number: number, result: "correct" | "incorrect") => void;
  retryAnswer: (number: number) => void;
  cancelRetry: (number: number) => void;
};

export type NoteActions = {
  setNoteDraft: (id: number, section: number, target: NoteTarget, content: string | null) => void;
  saveNote: (target: NoteTarget, content: string, sectionIndex?: number) => void;
  editNote: (note: ReadingNote, content: string) => void;
};

export type StudyState = StudyData &
  MaterialActions &
  ReadingActions &
  PracticeActions &
  NoteActions & {
    currentMaterialId: number | null;
    // 从笔记跳回原文时，暂存本次练习所在的小节和节内位置。
    practiceReturn: ReadingLocation | null;
    // 未确认的笔记只属于本次会话，不进入材料快照或自动保存队列。
    noteDrafts: Record<number, ReadingNote[]>;
  };

export type StudySlice<Actions> = StateCreator<StudyState, [], [], Actions>;
