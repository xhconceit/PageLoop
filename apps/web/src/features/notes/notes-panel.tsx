import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { type Ref, useImperativeHandle } from "react";
import type { LibraryMaterial, ReadingNote } from "../../data/state/material";
import { noteKey, sourceLabel } from "../../data/state/selectors";
import { useStudyStore } from "../../data/state/study-store";
import { PdfClip } from "../../shared/components/pdf-clip";
import { useListFocus } from "../../shared/hooks/use-list-focus";
import { retainScrollPosition } from "../../shared/study/retain-scroll-position";
import { studyEmpty, studyPanel, studyScroll } from "../../shared/study/study-styles";
import type { NoteRequest } from "./note-dialog";

type NotesPanelProps = {
  ref: Ref<NotesHandle>;
  material: Pick<LibraryMaterial, "id" | "book" | "materialName" | "notes">;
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
  const draftCount = useStudyStore((state) => state.noteDrafts[material.id]?.length ?? 0);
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
        共 {notes.length} 条笔记{draftCount ? ` · ${draftCount} 份草稿` : ""} ·{" "}
        {noteScope(material)}
      </p>
      <DraftList material={material} onEdit={onEdit} />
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
          hasDrafts={draftCount > 0}
          onEdit={onEdit}
          onReturn={onReturn}
        />
      )}
    </section>
  );
}

// 新摘录在正文中还没有笔记标记，尤其是图片选框，允许直接从这里继续编辑。
function DraftList({ material, onEdit }: Pick<NotesPanelProps, "material" | "onEdit">) {
  const drafts = useStudyStore((state) => state.noteDrafts[material.id]);
  if (!drafts?.length) {
    return null;
  }
  return (
    <fieldset
      className={`${studyScroll} border-control-border mx-auto max-h-32 w-full max-w-180 min-w-0 shrink-0 overflow-y-auto border-b py-2`}
      aria-label="本次会话的笔记草稿"
    >
      {drafts.map((draft) => {
        const key = noteKey(draft);
        const note = material.notes.find((item) => noteKey(item) === key);
        return (
          <div key={key} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-xs">
              {sourceLabel(material.book, draft.sectionIndex)} · {draft.content || "未保存的修改"}
            </span>
            <Button
              type="button"
              variant="link"
              size="sm"
              aria-haspopup="dialog"
              onClick={(event) => {
                const trigger = event.currentTarget;
                onEdit(note ? { note, trigger } : { ...draft, trigger });
              }}
            >
              继续草稿
            </Button>
          </div>
        );
      })}
    </fieldset>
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
  hasDrafts: boolean;
};

function EmptyNotes({ ref, unit, hasDrafts, onEdit, onReturn }: EmptyProps) {
  const textHelp = onReturn ? "回到教材后，选中原文即可添加批注。" : "选中教材文字即可添加批注。";
  const help = unit === "页" ? "可用「框选」摘录图片，或选中文字添加批注。" : textHelp;
  return (
    <div className={`${studyEmpty} text-center`}>
      {hasDrafts ? (
        <p className="text-xs font-normal">草稿只在当前窗口保留，请在退出前保存。</p>
      ) : (
        <>
          <Icon name="pencil-line" size="xl" />
          <p>还没有读书笔记</p>
          <p className="text-xs font-normal">{help}</p>
        </>
      )}
      <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
        <Button
          ref={ref}
          type="button"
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
