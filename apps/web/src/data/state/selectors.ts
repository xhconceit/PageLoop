import { questionInProgress } from "@pageloop/quiz/practice";
import type { Textbook } from "@pageloop/reader";
import type { LibraryMaterial, NoteSource, ReadingNote, StudyData } from "./material";
import { type NoteTarget, targetKey } from "./pdf-area";

type Library = Pick<StudyData, "materials">;

export function recentMaterialId({ materials }: Library) {
  return materials[0]?.id ?? null;
}

export function currentMaterial({
  materials,
  currentMaterialId,
}: Library & { currentMaterialId: number | null }) {
  if (currentMaterialId === null) {
    return;
  }
  const item = materials.find((material) => material.id === currentMaterialId);
  return item?.book ? item : undefined;
}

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
