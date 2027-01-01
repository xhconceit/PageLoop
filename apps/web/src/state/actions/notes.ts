import type { LibraryMaterial, ReadingNote } from "../material";
import { isPdfArea, type NoteTarget } from "../pdf-area";
import { currentMaterial, currentNote } from "../selectors";
import type { NoteActions, StudySlice } from "../study-types";
import { updateCurrent } from "./update-current";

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

export const createNoteActions: StudySlice<NoteActions> = (set) => ({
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
});
