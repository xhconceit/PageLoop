import type { NoteRequest } from "../notes/note-dialog";
import { NotesPanel } from "../notes/notes-panel";
import type { ReviewControls } from "../practice/mistake-review";
import { PracticePanel } from "../practice/practice-panel";
import type { LibraryMaterial } from "./reader-store";
import type { ReadSource, StudyTool } from "./study-tools";

type PanelProps = {
  tool: StudyTool;
  review: ReviewControls;
  material: LibraryMaterial;
  onRead: ReadSource;
  onEdit: (request: NoteRequest) => void;
  onCloseNotes?: () => void;
};

export function StudyPanels({ tool, material, review, onRead, onEdit, onCloseNotes }: PanelProps) {
  return (
    <>
      <PracticePanel
        material={material}
        hidden={tool !== "practice"}
        onRead={() => onRead()}
        review={review}
      />
      <NotesPanel
        material={material}
        hidden={tool !== "notes"}
        onRead={onRead}
        onEdit={onEdit}
        onClose={onCloseNotes}
      />
    </>
  );
}
