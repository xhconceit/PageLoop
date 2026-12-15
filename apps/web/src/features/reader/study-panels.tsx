import type { Ref } from "react";
import { useShallow } from "zustand/react/shallow";
import type { NoteRequest } from "../notes/note-dialog";
import { type NotesHandle, NotesPanel } from "../notes/notes-panel";
import type { ReviewControls } from "../practice/mistake-review";
import { PracticePanel } from "../practice/practice-panel";
import { useReaderStore } from "./reader-store";
import type { ReadSource, StudyTool } from "./study-tools";

type PanelProps = {
  notesRef: Ref<NotesHandle>;
  tool: StudyTool;
  review: ReviewControls;
  readerVisible: boolean;
  onRead: ReadSource;
  onEdit: (request: NoteRequest) => void;
  onCloseNotes: (() => void) | undefined;
};

function PracticeContent({ tool, onRead, review }: Pick<PanelProps, "tool" | "onRead" | "review">) {
  const material = useReaderStore(
    useShallow((state) => {
      const current = state.materials[0];
      if (!current) {
        return;
      }
      const { book, quiz, practice, selectedSectionIndex } = current;
      return { book, quiz, practice, selectedSectionIndex };
    }),
  );
  if (!material) {
    return null;
  }
  return (
    <PracticePanel
      material={material}
      hidden={tool !== "practice"}
      onRead={() => onRead()}
      review={review}
    />
  );
}

export function StudyPanels({
  notesRef,
  tool,
  review,
  readerVisible,
  onRead,
  onEdit,
  onCloseNotes,
}: PanelProps) {
  const material = useReaderStore(
    useShallow((state) => {
      const current = state.materials[0];
      if (!current) {
        return;
      }
      const { book, materialName, notes } = current;
      return { book, materialName, notes };
    }),
  );
  if (!material) {
    return null;
  }
  return (
    <>
      <PracticeContent tool={tool} onRead={onRead} review={review} />
      <NotesPanel
        ref={notesRef}
        material={material}
        hidden={tool !== "notes"}
        onRead={onRead}
        onEdit={onEdit}
        onReturn={readerVisible ? undefined : () => onRead("current")}
        onClose={onCloseNotes}
      />
    </>
  );
}
