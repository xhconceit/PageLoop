import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { type Ref, useImperativeHandle } from "react";
import { useListFocus } from "../../hooks/use-list-focus";
import {
  type LibraryMaterial,
  noteKey,
  type ReadingNote,
  sourceLabel,
} from "../reader/reader-store";
import { retainScrollPosition } from "../reader/retain-scroll-position";
import { studyEmpty, studyPanel, studyScroll } from "../reader/study-styles";
import type { NoteRequest } from "./note-dialog";
import { PdfClip } from "./pdf-clip";

type NotesPanelProps = {
  ref: Ref<NotesHandle>;
  material: Pick<LibraryMaterial, "book" | "materialName" | "notes">;
  hidden: boolean;
  onEdit: (request: NoteRequest) => void;
  onRead: (note: ReadingNote) => void;
  onReturn: (() => void) | undefined;
  onClose: (() => void) | undefined;
};

export type NotesHandle = {
  focusEditor: (note?: ReadingNote) => boolean;
};

function noteScope({ materialName, book, notes }: NotesPanelProps["material"]) {
  // 笔记始终来自整本教材。只有全部笔记同属一章时才显示章号。
  const first = notes[0];
  const chapter = first && book.sections[first.sectionIndex]?.title.match(/^(\d+)\./)?.[1];
  if (
    chapter &&
    notes.every(({ sectionIndex }) => book.sections[sectionIndex]?.title.startsWith(`${chapter}.`))
  ) {
    return `第 ${chapter} 章`;
  }
  return materialName;
}

export function NotesPanel({
  ref,
  material,
  hidden,
  onRead,
  onEdit,
  onReturn,
  onClose,
}: NotesPanelProps) {
  const { book, notes } = material;
  const { register, focus } = useListFocus<string>();
  // 布局切换会重建列表。编辑后按摘录位置找回原条目，首次新增后聚焦新笔记。
  useImperativeHandle(
    ref,
    () => ({
      focusEditor(note = notes[0]) {
        const button = focus(note ? noteKey(note) : "new");
        return button === document.activeElement;
      },
    }),
    [focus, notes],
  );
  const unit = book.format === "PDF" ? "页" : "节";
  return (
    <section id="notes" aria-label="笔记" hidden={hidden} className={studyPanel}>
      <header className="flex h-12.5 shrink-0 items-center justify-between">
        <h2 className="text-md flex items-center gap-2 font-semibold">
          <Icon name="pencil-line" className="text-brand-accent" />
          读书笔记
        </h2>
        {onClose ? (
          <Button
            type="button"
            variant="tool"
            shape="circle"
            size="sm"
            aria-label="关闭笔记"
            className="text-muted-foreground hover:bg-background border-0 bg-transparent"
            onClick={onClose}
          >
            <Icon name="x" />
          </Button>
        ) : null}
      </header>
      <p className="text-muted-foreground border-control-border mx-auto w-full max-w-180 shrink-0 truncate border-b pt-0.5 pb-2.5 text-xs font-normal">
        共 {notes.length} 条笔记 · {noteScope(material)}
      </p>
      {notes.length ? (
        <div
          className={`${studyScroll} min-h-0 flex-1 overflow-y-auto overscroll-contain pb-5`}
          ref={retainScrollPosition}
        >
          <ol className="divide-control-border mx-auto w-full max-w-180 divide-y">
            {notes.map((note) => (
              <NoteItem
                key={noteKey(note)}
                ref={(button) => register(noteKey(note), button)}
                note={note}
                book={book}
                unit={unit}
                onEdit={onEdit}
                onRead={onRead}
              />
            ))}
          </ol>
        </div>
      ) : (
        <EmptyNotes
          ref={(button) => register("new", button)}
          unit={unit}
          onEdit={onEdit}
          onReturn={onReturn}
        />
      )}
    </section>
  );
}

type ItemProps = Pick<NotesPanelProps, "onRead" | "onEdit"> & {
  ref: Ref<HTMLButtonElement>;
  book: LibraryMaterial["book"];
  note: ReadingNote;
  unit: "节" | "页";
};

function NoteItem({ ref, book, note, unit, onRead, onEdit }: ItemProps) {
  const { sectionIndex, range, content } = note;
  const section = book.sections[sectionIndex];
  if (!section) {
    return null;
  }
  const location = sourceLabel(book, sectionIndex);
  const kind = range ? "原文批注" : `整${unit}笔记`;
  const label = note.area ? "图片摘录" : kind;
  return (
    <li className="space-y-2 py-3.5 wrap-anywhere">
      <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-x-2 text-xs font-normal">
        <span className="font-medium sm:hidden">{label}</span>
        <span className="order-last w-full sm:order-none sm:w-auto sm:min-w-0 sm:flex-1">
          {location === section.title ? location : `${location} · ${section.title}`}
        </span>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant="link"
            size="sm"
            className="hover:bg-accent-soft h-11 min-w-11 font-normal sm:h-8.5"
            onClick={() => onRead(note)}
          >
            跳到原文
          </Button>
          <Button
            ref={ref}
            type="button"
            variant="link"
            size="sm"
            className="hover:bg-accent-soft h-11 min-w-11 font-normal sm:h-8.5"
            aria-haspopup="dialog"
            onClick={(event) => onEdit({ note, trigger: event.currentTarget })}
          >
            编辑
          </Button>
        </div>
      </div>
      {range ? (
        <blockquote className="border-brand-accent bg-background text-muted-foreground text-md rounded-r-sm border-l-3 px-3 py-2 leading-relaxed whitespace-pre-wrap">
          {section.body.slice(range.start, range.end)}
        </blockquote>
      ) : null}
      {note.area && book.originalFile ? (
        <PdfClip
          clip={{ file: book.originalFile, area: note.area, pageNumber: sectionIndex + 1 }}
        />
      ) : null}
      {content ? <p className="text-md leading-loose whitespace-pre-wrap">{content}</p> : null}
    </li>
  );
}

type EmptyProps = Pick<NotesPanelProps, "onEdit" | "onReturn"> & {
  ref: Ref<HTMLButtonElement>;
  unit: "节" | "页";
};

function EmptyNotes({ ref, unit, onEdit, onReturn }: EmptyProps) {
  const textHelp = onReturn ? "回到教材后，选中原文即可添加批注。" : "选中教材文字即可添加批注。";
  const help = unit === "页" ? "可用「框选」摘录图片，或选中文字添加批注。" : textHelp;
  return (
    <div className={`${studyEmpty} text-center`}>
      <Icon name="pencil-line" size="xl" />
      <p>还没有读书笔记</p>
      <p className="text-xs font-normal">{help}</p>
      <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
        <Button
          ref={ref}
          type="button"
          shape="pill"
          aria-haspopup="dialog"
          onClick={(event) => onEdit({ range: null, trigger: event.currentTarget })}
        >
          记本{unit}笔记
        </Button>
        {onReturn ? (
          <Button type="button" variant="link" onClick={onReturn}>
            回到教材
          </Button>
        ) : null}
      </div>
    </div>
  );
}
