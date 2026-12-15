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
import { cn } from "@pageloop/ui/lib/utils";
import { type Ref, useId, useRef, useState } from "react";
import { type LibraryMaterial, type ReadingNote, useReaderStore } from "../reader/reader-store";
import { studyScroll } from "../reader/study-styles";
import type { TextRange } from "../reader/text-marks";

export type NoteRequest = { trigger: HTMLElement | null } & (
  | { note: ReadingNote; range?: never }
  | { range: TextRange | null; note?: never }
);

type NoteDialogProps = {
  material: Pick<LibraryMaterial, "book" | "selectedSectionIndex">;
  request: NoteRequest;
  onClose: () => void;
};

export function NoteDialog({ material, request, onClose }: NoteDialogProps) {
  const { note } = request;
  const range = note ? note.range : request.range;
  const source = material.book.sections[note?.sectionIndex ?? material.selectedSectionIndex];
  const title = source?.title;
  const quote = range && source?.body.slice(range.start, range.end);
  const quoteId = useId();
  const [expanded, setExpanded] = useState(true);
  const [open, setOpen] = useState(true);
  const input = useRef<HTMLTextAreaElement>(null);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        size="sm"
        className="gap-3.5 shadow-xl [@media(height<=24rem)]:gap-2 [@media(height<=24rem)]:py-3"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          input.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onClose();
          restoreNoteFocus(request.trigger);
        }}
      >
        <DialogHeader className="shrink-0">
          <div className="flex items-center gap-2">
            <DialogTitle className="mr-auto text-xl">{note ? "编辑笔记" : "添加笔记"}</DialogTitle>
            {quote ? (
              <Button
                type="button"
                size="sm"
                variant="link"
                aria-expanded={expanded}
                aria-controls={quoteId}
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? "收起摘录" : "展开摘录"}
                <Icon
                  name="chevron-down"
                  size="sm"
                  className={expanded ? "rotate-180" : undefined}
                />
              </Button>
            ) : null}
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
            id={quoteId}
            hidden={!expanded}
            aria-label="原文摘录"
            className={cn(
              studyScroll,
              "border-brand-accent bg-practice-surface text-muted-foreground max-h-24 shrink-0 overflow-y-auto overscroll-contain rounded-r-md border-l-3 px-3.5 py-2.5 text-sm leading-loose whitespace-pre-wrap",
              "[@media(height<=24rem)]:max-h-12 [@media(height<=24rem)]:py-1 [@media(height<=24rem)]:leading-6",
            )}
          >
            {quote}
          </blockquote>
        ) : null}
        <NoteForm ref={input} open={open} request={request} onSave={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function restoreNoteFocus(trigger: HTMLElement | null) {
  // 保存首条笔记后，空状态入口已被列表替换。优先把焦点留在当前笔记面板。
  const target = trigger?.isConnected
    ? trigger
    : document.querySelector<HTMLElement>('#notes:not([hidden]) [aria-haspopup="dialog"]');
  target?.focus({ preventScroll: true });
  // 编辑期间侧栏可能已收起，原按钮无法聚焦时回到底部入口。
  if (document.activeElement !== target) {
    document.getElementById("open-notes")?.focus({ preventScroll: true });
  }
}

type FormProps = {
  ref: Ref<HTMLTextAreaElement>;
  open: boolean;
  request: NoteRequest;
  onSave: () => void;
};

function NoteForm({ ref, open, request, onSave }: FormProps) {
  const editNote = useReaderStore((state) => state.editNote);
  const saveNote = useReaderStore((state) => state.saveNote);
  const [content, setContent] = useState(request.note?.content ?? "");
  const value = content.trim();
  const canSave = open && Boolean(value);

  return (
    <form
      className="flex min-h-0 flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!canSave) {
          return;
        }
        if (request.note) {
          editNote(request.note, value);
        } else {
          saveNote(request.range, value);
        }
        onSave();
      }}
    >
      <Textarea
        ref={ref}
        aria-label="笔记内容"
        placeholder="写下你的理解、易错点或补充推导…"
        minRows={3}
        maxRows={6}
        className="text-md min-h-16 rounded-lg px-3.5 py-3 leading-loose [@media(height<=24rem)]:py-1 [@media(height<=24rem)]:leading-6"
        value={content}
        onChange={(event) => setContent(event.currentTarget.value)}
      />
      <DialogFooter className="shrink-0">
        <span className="text-muted-foreground text-xxs mr-auto">刷新页面后笔记会清空</span>
        <div className="flex gap-2">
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
          <Button type="submit" shape="pill" className="h-11 px-4.5 text-sm" disabled={!canSave}>
            保存笔记
          </Button>
        </div>
      </DialogFooter>
    </form>
  );
}
