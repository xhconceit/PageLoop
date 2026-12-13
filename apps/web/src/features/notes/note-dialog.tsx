import { Button } from "@pageloop/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@pageloop/ui/components/dialog";
import { Icon } from "@pageloop/ui/components/icon";
import { Textarea } from "@pageloop/ui/components/textarea";
import { useRef, useState } from "react";
import { type LibraryMaterial, type ReadingNote, useReaderStore } from "../reader/reader-store";
import type { TextRange } from "../reader/text-marks";

export type NoteRequest = { trigger: HTMLElement | null } & (
  | { note: ReadingNote }
  | { range: TextRange | null }
);

type NoteDialogProps = {
  material: LibraryMaterial;
  request: NoteRequest;
  onClose: () => void;
};

export function NoteDialog({ material, request, onClose }: NoteDialogProps) {
  const editNote = useReaderStore((state) => state.editNote);
  const saveNote = useReaderStore((state) => state.saveNote);
  const note = "note" in request ? request.note : null;
  const range = "range" in request ? request.range : request.note.range;
  const source = material.book.sections[note?.sectionIndex ?? material.selectedSectionIndex];
  const title = source?.title;
  const quote = range && source?.body.slice(range.start, range.end);
  const [open, setOpen] = useState(true);
  const [content, setContent] = useState(note?.content ?? "");
  const input = useRef<HTMLTextAreaElement>(null);
  const value = content.trim();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        size="sm"
        className="gap-3.5 shadow-xl"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          input.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onClose();
          const { trigger } = request;
          // 在编辑中跨过分栏断点时，原按钮可能已经随抽屉或侧栏卸载。
          const target = trigger?.isConnected ? trigger : document.getElementById("open-notes");
          target?.focus({ preventScroll: true });
        }}
      >
        <DialogHeader>
          <div className="flex items-center justify-between">
            <DialogTitle className="text-section">{note ? "编辑笔记" : "添加笔记"}</DialogTitle>
            <DialogClose asChild>
              <Button
                type="button"
                variant="tool"
                shape="circle"
                size="sm"
                aria-label="关闭"
                className="text-muted-foreground hover:bg-practice-surface border-0 bg-transparent"
              >
                <Icon name="x" />
              </Button>
            </DialogClose>
          </div>
          <DialogDescription className={quote ? "sr-only" : "truncate"} title={title}>
            {title}
          </DialogDescription>
        </DialogHeader>
        {quote ? (
          <blockquote
            aria-label="原文摘录"
            className="study-scroll note-excerpt border-brand-accent bg-practice-surface text-muted-foreground shrink-0 overflow-y-auto overscroll-contain rounded-r-md border-l-3 px-3.5 py-2.5 text-sm leading-loose whitespace-pre-wrap"
          >
            {quote}
          </blockquote>
        ) : null}
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (open && value) {
              if ("note" in request) {
                editNote(request.note, value);
              } else {
                saveNote(request.range, value);
              }
              setOpen(false);
            }
          }}
        >
          <Textarea
            ref={input}
            aria-label="笔记内容"
            placeholder="写下你的理解、易错点或补充推导…"
            minRows={3}
            maxRows={6}
            className="min-h-32 rounded-lg px-3.5 py-3 text-base leading-loose"
            value={content}
            onChange={(event) => setContent(event.currentTarget.value)}
          />
          <DialogFooter>
            <span className="text-muted-foreground text-xxs mr-auto w-full sm:w-auto">
              刷新页面后笔记会清空
            </span>
            <DialogClose asChild>
              <Button
                type="button"
                variant="tool"
                shape="pill"
                className="bg-practice-surface h-11 border-0 px-4.5 text-sm"
              >
                取消
              </Button>
            </DialogClose>
            <Button
              type="submit"
              shape="pill"
              className="h-11 px-4.5 text-sm"
              disabled={!open || !value}
            >
              保存笔记
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
