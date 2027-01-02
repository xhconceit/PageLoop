import { create } from "zustand";
import { createMaterialActions } from "./actions/material";
import { createNoteActions } from "./actions/notes";
import { createPracticeActions } from "./actions/practice";
import { createReadingActions } from "./actions/reading";
import type { StudyState } from "./study-types";

export const useStudyStore = create<StudyState>()((...args) => ({
  materials: [],
  currentMaterialId: null,
  nextMaterialId: 1,
  lastRemovedId: null,
  practiceReturn: null,
  noteDrafts: {},
  ...createMaterialActions(...args),
  ...createReadingActions(...args),
  ...createPracticeActions(...args),
  ...createNoteActions(...args),
}));
