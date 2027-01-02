import type { PdfLayout } from "@pageloop/reader/pdf";
import { Button } from "@pageloop/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@pageloop/ui/components/dialog";
import { Icon } from "@pageloop/ui/components/icon";
import { useRef } from "react";
import type { ReadingNote } from "../../../data/state/material";
import { pageUnits, targetKey } from "../../../data/state/pdf-area";
import { PdfClip } from "../../../shared/components/pdf-clip";
import type { Clip } from "../../../shared/documents/pdf/pdf-document";
import type { EditNote } from "./text-annotations";

type Entry = {
  note: ReadingNote;
  clip?: Clip | undefined;
  quote: string;
  start: number;
  end: number;
  y: number;
  key: string;
};
type Group = { top: number; entries: [Entry, ...Entry[]] };

// 只缩放摘录落点。缩小原页时，相邻行放不下两个按钮也共用同一个入口。
function groupEntries(entries: Entry[], scale: number, height: number) {
  const groups: Group[] = [];
  for (const entry of entries) {
    const top = Math.max(0, Math.min(entry.y * scale - 16, height * scale - 32));
    const last = groups.at(-1);
    if (last && top - last.top < 36) {
      last.entries.push(entry);
    } else {
      groups.push({ top, entries: [entry] });
    }
  }
  return groups;
}

export function pdfNoteMargin(
  layout: PdfLayout,
  body: string,
  notes: ReadingNote[],
  sectionIndex: number,
  edit: EditNote,
  file: Blob | undefined,
) {
  const entries: Entry[] = [];
  for (const note of notes) {
    if (note.sectionIndex !== sectionIndex) {
      continue;
    }
    if (note.area) {
      const { top, bottom } = note.area;
      entries.push({
        note,
        quote: "图片摘录",
        clip: file ? { file, pageNumber: sectionIndex + 1, area: note.area } : undefined,
        start: top,
        end: bottom,
        y: ((top + bottom) * layout.height) / (2 * pageUnits),
        key: targetKey(note.area),
      });
      continue;
    }
    if (!note.range) {
      continue;
    }
    const { start, end } = note.range;
    const run = layout.runs.find((item) => item.end >= end);
    if (run) {
      const y = run.style.top + run.style.fontSize / 2;
      entries.push({
        note,
        quote: body.slice(start, end),
        start,
        end,
        y,
        key: `${start}-${end}`,
      });
    }
  }
  if (!entries.length) {
    return null;
  }
  entries.sort((a, b) => a.y - b.y);
  return (scale: number) =>
    groupEntries(entries, scale, layout.height).map((group) => (
      <MarginButton key={group.entries[0].key} {...group} edit={edit} />
    ));
}

function MarginButton({ top, entries, edit }: Group & { edit: EditNote }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const chosen = useRef<ReadingNote | null>(null);
  const single = entries.length === 1 ? entries[0] : null;
  const title = single ? "查看笔记" : `查看 ${entries.length} 条摘录笔记`;
  const button = (
    <Button
      ref={trigger}
      type="button"
      variant="tool"
      shape="circle"
      size="sm"
      className="bg-accent-soft text-brand-accent absolute left-full ml-1 scroll-mr-1 border-0 select-none"
      style={{ top }}
      aria-haspopup="dialog"
      title={title}
      aria-label={single ? `编辑摘录笔记 · ${single.quote.slice(0, 20)}` : title}
      onClick={(event) => single && edit(single.note, event.currentTarget)}
    >
      <Icon name="message-square" />
      {!single && (
        <span className="bg-primary text-primary-foreground text-xxs absolute top-0 right-0 min-w-4 rounded-full px-0.5 leading-4 tabular-nums">
          {entries.length}
        </span>
      )}
    </Button>
  );
  if (single) {
    return button;
  }
  const ordered = entries.toSorted(
    (a, b) =>
      a.start - b.start || (a.note.area?.left ?? 0) - (b.note.area?.left ?? 0) || a.end - b.end,
  );
  return (
    <Dialog>
      <DialogTrigger asChild>{button}</DialogTrigger>
      <DialogContent
        size="sm"
        className="gap-3"
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          // 等选择弹窗交还焦点后再打开编辑器，编辑结束回到页边按钮。
          if (chosen.current && trigger.current) {
            event.preventDefault();
            edit(chosen.current, trigger.current);
            chosen.current = null;
          }
        }}
      >
        <DialogTitle>选择摘录笔记</DialogTitle>
        <ol className="space-y-2">
          {ordered.map(({ key, quote, note, clip }, index) => (
            <li key={key}>
              <DialogClose asChild>
                <Button
                  type="button"
                  variant="secondary"
                  className="h-auto w-full flex-col items-stretch gap-1 p-3 text-left font-normal wrap-anywhere whitespace-normal"
                  onClick={() => {
                    chosen.current = note;
                  }}
                >
                  <span className="border-brand-accent text-muted-foreground line-clamp-2 border-l-2 pl-2">
                    {quote}
                    {clip ? ` ${index + 1}` : null}
                  </span>
                  {clip ? <PdfClip clip={clip} /> : null}
                  {note.content ? (
                    <span className="line-clamp-2 text-sm">{note.content}</span>
                  ) : null}
                </Button>
              </DialogClose>
            </li>
          ))}
        </ol>
        <DialogClose asChild>
          <Button type="button" variant="secondary" className="self-end">
            取消
          </Button>
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
