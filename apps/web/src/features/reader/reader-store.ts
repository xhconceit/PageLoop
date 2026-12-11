import type { Textbook } from "@pageloop/reader";
import { create } from "zustand";
import type { ImportedQuiz } from "./quiz-import-summary";

type ReaderState = {
  book: Textbook | null;
  quiz: ImportedQuiz | null;
  selectedSectionIndex: number;
  replaceBook: (book: Textbook) => void;
  replaceQuiz: (quiz: ImportedQuiz) => void;
  selectSection: (index: number) => void;
};

export const useReaderStore = create<ReaderState>()((set) => ({
  book: null,
  quiz: null,
  selectedSectionIndex: 0,

  replaceBook: (book) => set({ book, quiz: null, selectedSectionIndex: 0 }),
  replaceQuiz: (quiz) => set({ quiz }),
  selectSection: (index) => set({ selectedSectionIndex: index }),
}));
