import { type RefObject, useRef, useState } from "react";
import type { NoteRequest } from "../../notes/note-dialog";
import type { NotesHandle } from "../../notes/notes-panel";

export function useNoteEditor(fallback: RefObject<HTMLButtonElement | null>) {
  const [request, setRequest] = useState<NoteRequest | null>(null);
  const notesRef = useRef<NotesHandle>(null);

  function close() {
    if (!request) {
      return;
    }
    setRequest(null);
    const { trigger, note } = request;
    trigger?.focus({ preventScroll: true });
    if (trigger === document.activeElement || notesRef.current?.focusEditor(note)) {
      return;
    }
    // 编辑期间切到窄屏，原列表可能已隐藏。
    fallback.current?.focus({ preventScroll: true });
  }

  return { request, notesRef, open: setRequest, close };
}
