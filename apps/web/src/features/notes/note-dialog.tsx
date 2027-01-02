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
import { useStorageState } from "../../data/persistence/persistence";
import type { LibraryMaterial, ReadingNote } from "../../data/state/material";
import type { PdfArea } from "../../data/state/pdf-area";
import { currentNote } from "../../data/state/selectors";
import { useStudyStore } from "../../data/state/study-store";
import type { TextRange } from "../../data/state/text-marks";
import { PdfClip } from "../../shared/components/pdf-clip";
import type { Clip } from "../../shared/documents/pdf/pdf-document";
import { studyScroll } from "../../shared/study/study-styles";
import { RecognizeClip } from "./recognize-clip";

export type NoteRequest = { trigger: HTMLElement | null; sectionIndex?: number } & (
  | { note: ReadingNote; range?: never; area?: never }
  | { note?: never; range: null; area: PdfArea }
  | { range: TextRange | null; note?: never; area?: never }
);

type NoteDialogProps = {
  material: Pick<LibraryMaterial, "id" | "book" | "selectedSectionIndex">;
  request: NoteRequest;
  onClose: () => void;
};

function noteSource(material: NoteDialogProps["material"], request: NoteRequest) {
  const { note } = request;
  const range = note ? note.range : request.range;
  const index = note?.sectionIndex ?? request.sectionIndex ?? material.selectedSectionIndex;
  const area = note?.area ?? request.area;
  const file = material.book.originalFile;
  const clip = area && file ? { file, area, pageNumber: index + 1 } : undefined;
  const source = material.book.sections[index];
  const title = source?.title;
  const quote = range && source?.body.slice(range.start, range.end);
  const heading = note ? "编辑笔记" : "添加笔记";
  return { index, clip, title, quote, heading: clip ? "图片摘录" : heading };
}

export function NoteDialog({ material, request, onClose }: NoteDialogProps) {
  const { index, clip, title, quote, heading } = noteSource(material, request);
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
          materialId={material.id}
          sectionIndex={index}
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
  materialId: number;
  sectionIndex: number;
  clip: Clip | undefined;
  ref: Ref<HTMLTextAreaElement>;
  open: boolean;
  request: NoteRequest;
  onSave: () => void;
};

function NoteForm({ materialId, sectionIndex, ref, open, request, onSave, clip }: FormProps) {
  const browserOnly = useStorageState((state) => state.status.phase === "browser");
  const editNote = useStudyStore((state) => state.editNote);
  const saveNote = useStudyStore((state) => state.saveNote);
  const setDraft = useStudyStore((state) => state.setNoteDraft);
  const source = request.note ?? request;
  const target = source.area ?? source.range;
  function readDraft(notes: ReadingNote[] = []) {
    return currentNote({ selectedSectionIndex: sectionIndex, notes }, target)?.content;
  }
  const draft = useStudyStore((state) => readDraft(state.noteDrafts[materialId]));
  const content = draft ?? request.note?.content ?? "";
  function change(next: string | null) {
    setDraft(materialId, sectionIndex, target, next);
  }
  function appendText(text: string) {
    // 识别期间可能继续输入，追加到完成时的草稿。
    const latest =
      readDraft(useStudyStore.getState().noteDrafts[materialId]) ?? request.note?.content;
    change(latest ? `${latest}\n${text}` : text);
  }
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
          saveNote(target, value, sectionIndex);
        }
        change(null);
        onSave();
      }}
    >
      {clip && open ? <RecognizeClip clip={clip} onText={appendText} /> : null}
      <Textarea
        ref={ref}
        aria-label="笔记内容"
        placeholder={clip ? "可直接保存图片，也可以补充笔记…" : "写下你的理解、易错点或补充推导…"}
        minRows={3}
        maxRows={6}
        className="text-md min-h-16 rounded-lg px-3.5 py-3 leading-loose [@media(height<=24rem)]:py-1 [@media(height<=24rem)]:leading-6"
        value={content}
        onChange={(event) => change(event.currentTarget.value)}
      />
      <DialogFooter className="shrink-0">
        <span className="text-muted-foreground text-xxs mr-auto">
          {draft !== undefined ? "草稿仅本次保留，取消会丢弃" : null}
          {draft === undefined && (browserOnly ? "刷新页面后笔记会清空" : "保存后写入本机资料库")}
        </span>
        <div className="flex gap-2">
          <DialogClose asChild>
            <Button type="button" variant="secondary" onClick={() => change(null)}>
              取消
            </Button>
          </DialogClose>
          <Button type="submit" disabled={!canSave}>
            {clip ? "保存摘录" : "保存笔记"}
          </Button>
        </div>
      </DialogFooter>
    </form>
  );
}
