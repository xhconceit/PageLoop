import type { Textbook } from "@pageloop/reader";
import { create } from "zustand";
import type { ImportedQuiz } from "../import/prepare-import";

type BookImport = {
  fileName: string;
  name?: string;
  quiz?: ImportedQuiz | null;
};

export type LibraryMaterial = {
  id: number;
  materialName: string;
  bookFileName: string;
  book: Textbook;
  quiz: ImportedQuiz | null;
  selectedSectionIndex: number;
};

type ReaderState = {
  // 按最近打开顺序排列，首项即当前阅读的资料。
  materials: LibraryMaterial[];
  replaceBook: (book: Textbook, options?: BookImport) => void;
  openMaterial: (id: number) => void;
  replaceQuiz: (quiz: ImportedQuiz) => void;
  selectSection: (index: number) => void;
};

export const useReaderStore = create<ReaderState>()((set) => ({
  materials: [],

  replaceBook: (book, options) =>
    set(({ materials }) => ({
      materials: [
        {
          id: materials.length + 1,
          book,
          materialName: options?.name?.trim() || book.title,
          bookFileName: options?.fileName ?? "",
          quiz: options?.quiz ?? null,
          selectedSectionIndex: 0,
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
      return { materials: [selected, ...materials.slice(0, index), ...materials.slice(index + 1)] };
    }),
  replaceQuiz: (quiz) =>
    set((state) => {
      const [current, ...others] = state.materials;
      return current ? { materials: [{ ...current, quiz }, ...others] } : state;
    }),
  selectSection: (index) =>
    set((state) => {
      const [current, ...others] = state.materials;
      if (!current?.book.sections[index] || index === current.selectedSectionIndex) {
        return state;
      }
      return { materials: [{ ...current, selectedSectionIndex: index }, ...others] };
    }),
}));
