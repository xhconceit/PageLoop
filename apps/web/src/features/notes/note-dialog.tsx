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
import type { PdfArea } from "../reader/pdf-area";
import type { Clip } from "../reader/pdf-document";
import { useStorageState } from "../reader/persistence";
import { type LibraryMaterial, type ReadingNote, useReaderStore } from "../reader/reader-store";
import { studyScroll } from "../reader/study-styles";
import type { TextRange } from "../reader/text-marks";
import { PdfClip, RecognizeClip } from "./pdf-clip";

export type NoteRequest = { trigger: HTMLElement | null } & (
  | { note: ReadingNote; range?: never; area?: never }
  | { note?: never; range: null; area: PdfArea }
  | { range: TextRange | null; note?: never; area?: never }
);

type NoteDialogProps = {
  material: Pick<LibraryMaterial, "book" | "selectedSectionIndex">;
  request: NoteRequest;
  onClose: () => void;
};

function noteSource(material: NoteDialogProps["material"], request: NoteRequest) {
  const { note } = request;
  const range = note ? note.range : request.range;
  const index = note?.sectionIndex ?? material.selectedSectionIndex;
  const area = note?.area ?? request.area;
  const file = material.book.originalFile;
  const clip = area && file ? { file, area, pageNumber: index + 1 } : undefined;
  const source = material.book.sections[index];
  const title = source?.title;
  const quote = range && source?.body.slice(range.start, range.end);
  const heading = note ? "编辑笔记" : "添加笔记";
  return { clip, title, quote, heading: clip ? "图片摘录" : heading };
}

export function NoteDialog({ material, request, onClose }: NoteDialogProps) {
  const { clip, title, quote, heading } = noteSource(material, request);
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
          if (!open) {
            onClose();
          }
        }}
      >
        <DialogHeader className="shrink-0">
          <div className="flex items-center gap-2">
            <DialogTitle className="mr-auto text-xl">{heading}</DialogTitle>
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
        {clip ? <PdfClip clip={clip} /> : null}
        <NoteForm
          clip={clip}
          ref={input}
          open={open}
          request={request}
          onSave={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

type FormProps = {
  clip: Clip | undefined;
  ref: Ref<HTMLTextAreaElement>;
  open: boolean;
  request: NoteRequest;
  onSave: () => void;
};

function NoteForm({ ref, open, request, onSave, clip }: FormProps) {
  const browserOnly = useStorageState((state) => state.status.phase === "browser");
  const editNote = useReaderStore((state) => state.editNote);
  const saveNote = useReaderStore((state) => state.saveNote);
  const [content, setContent] = useState(request.note?.content ?? "");
  const value = content.trim();
  const canSave = open && Boolean(value || clip);

  return (
    <form
      className={cn("flex min-h-0 flex-col gap-4", clip && "shrink-0 gap-3")}
      onSubmit={(event) => {
        event.preventDefault();
        if (!canSave) {
          return;
        }
        if (request.note) {
          editNote(request.note, value);
        } else {
          saveNote(request.area ?? request.range, value);
        }
        onSave();
      }}
    >
      {clip && open ? (
        <RecognizeClip
          clip={clip}
          onText={(text) => setContent((draft) => (draft ? `${draft}\n${text}` : text))}
        />
      ) : null}
      <Textarea
        ref={ref}
        aria-label="笔记内容"
        placeholder={clip ? "可直接保存图片，也可以补充笔记…" : "写下你的理解、易错点或补充推导…"}
        minRows={3}
        maxRows={6}
        className="text-md min-h-16 rounded-lg px-3.5 py-3 leading-loose [@media(height<=24rem)]:py-1 [@media(height<=24rem)]:leading-6"
        value={content}
        onChange={(event) => setContent(event.currentTarget.value)}
      />
      <DialogFooter className="shrink-0">
        <span className="text-muted-foreground text-xxs mr-auto">
          {browserOnly ? "刷新页面后笔记会清空" : "保存后写入本机资料库"}
        </span>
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
            {clip ? "保存摘录" : "保存笔记"}
          </Button>
        </div>
      </DialogFooter>
    </form>
  );
}
