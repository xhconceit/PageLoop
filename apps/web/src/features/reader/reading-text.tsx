import type { PdfLayout } from "@pageloop/reader/pdf";
import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { cn } from "@pageloop/ui/lib/utils";
import {
  Fragment,
  type ReactNode,
  type Ref,
  type RefObject,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import { pdfNoteMargin } from "./pdf-note-margin";
import { PdfPage } from "./pdf-page";
import type { NoteSource, ReadingNote } from "./reader-store";
import { SelectionTools } from "./selection-tools";
import { markedRuns, type TextMarks, type TextRange } from "./text-marks";
import type { PageView } from "./use-pdf-page";

function markedPart(text: string, offset: number, run: ReturnType<typeof markedRuns>[number]) {
  const part = run.underline ? (
    <u className="decoration-brand-accent underline decoration-2 underline-offset-4">{text}</u>
  ) : (
    text
  );
  return run.highlight ? (
    <mark key={offset} className="bg-(--amber-200)/65 text-inherit">
      {part}
    </mark>
  ) : (
    <Fragment key={offset}>{part}</Fragment>
  );
}

type EditNote = (note: ReadingNote, trigger: HTMLButtonElement) => void;

// 气泡跟随摘录的最后一段，按钮只含图标，文字偏移不随笔记增减而改变。
function noteButtons(body: string, notes: ReadingNote[], index: number, edit: EditNote) {
  const buttons = new Map<number, ReactNode[]>();
  for (const note of notes) {
    if (note.sectionIndex !== index || !note.range) {
      continue;
    }
    const { start, end } = note.range;
    const next = body.indexOf("\n", end);
    const paragraphEnd = next < 0 ? body.length : next;
    const group = buttons.get(paragraphEnd) ?? [];
    const preview = body.slice(start, Math.min(end, start + 20));
    group.push(
      <Button
        key={`${start}-${end}`}
        type="button"
        variant="tool"
        shape="circle"
        size="xs"
        className="bg-accent-soft text-brand-accent mx-0.75 size-6 border-0 align-middle select-none"
        aria-haspopup="dialog"
        aria-label={`编辑摘录笔记 · ${preview}`}
        title="查看笔记"
        onClick={(event) => edit(note, event.currentTarget)}
      >
        <Icon name="message-square" size="sm" />
      </Button>,
    );
    buttons.set(paragraphEnd, group);
  }
  return buttons;
}

// 将换行保留为段落之间的文本节点，让 DOM 选区的偏移和原文一致。
function paragraphs(body: string, marks: TextMarks, buttons: Map<number, ReactNode[]>) {
  const blocks: ReactNode[] = [];
  let line: ReactNode[] = [];
  function finishLine(end: number) {
    if (line.length) {
      blocks.push(
        <p
          key={end}
          className="data-note-source:bg-accent-soft whitespace-pre-wrap not-first:mt-2.5"
        >
          {line}
          {buttons.get(end)}
        </p>,
      );
      line = [];
    }
  }
  for (const run of markedRuns(body, marks)) {
    for (const match of run.text.matchAll(/[^\n]+|\n/g)) {
      const offset = run.start + match.index;
      const text = match[0];
      if (text === "\n") {
        finishLine(offset);
        blocks.push(text);
      } else {
        line.push(markedPart(text, offset, run));
      }
    }
  }
  finishLine(body.length);
  return blocks;
}

// PDF 中同一行可能拆成多个字体、方向不同的片段。按原文字偏移切分标记，
// 把 PDF.js 单独返回的换行补回 DOM，跨行摘录才能与导入时的正文完全对齐。
function pdfText(body: string, layout: PdfLayout, marks: TextMarks) {
  const parts = markedRuns(body, marks);
  const nodes: ReactNode[] = [];
  let previous = 0;
  for (const { start, end, dir, style } of layout.runs) {
    nodes.push(body.slice(previous, start));
    nodes.push(
      <span
        key={start}
        dir={dir}
        style={style}
        className="absolute origin-top-left cursor-text whitespace-pre mix-blend-multiply"
      >
        {parts.map((part) => {
          const from = Math.max(start, part.start);
          const to = Math.min(end, part.start + part.text.length);
          return from < to ? markedPart(body.slice(from, to), from, part) : null;
        })}
      </span>,
    );
    previous = end;
  }
  nodes.push(body.slice(previous));
  return nodes;
}

type ReadingProps = {
  body: string;
  marks: TextMarks;
  material: NoteSource;
  onEditNote: EditNote;
  size: string;
  pdf: PageView | undefined;
  scrollRef: RefObject<HTMLElement | null>;
  onNote: (range: TextRange) => void;
  enabled: boolean;
};

type PassageProps = Pick<ReadingProps, "body" | "marks" | "material" | "onEditNote" | "size"> & {
  ref: Ref<HTMLDivElement>;
};

function TextPassage({
  ref,
  body,
  marks,
  material,
  onEditNote,
  size,
  unavailable,
}: PassageProps & { unavailable: boolean }) {
  const { notes, selectedSectionIndex } = material;
  // 字号和工具栏变化时保留段落节点，浏览器选区仍指向原文。
  const content = useMemo(
    () => paragraphs(body, marks, noteButtons(body, notes, selectedSectionIndex, onEditNote)),
    [body, marks, notes, selectedSectionIndex, onEditNote],
  );
  return (
    <>
      {unavailable ? (
        <p role="status" className="text-muted-foreground mb-3 text-sm">
          无法绘制 PDF 原页。{body.trim() ? "已显示提取的正文。" : "本页没有可提取的文字。"}
        </p>
      ) : null}
      <div
        ref={ref}
        data-passage="text"
        className={cn(
          "text-md selection:bg-brand-accent/18 font-serif leading-loose font-normal tracking-wide selection:text-inherit",
          "data-[size=大]:text-lg data-[size=小]:text-sm data-[size=特大]:text-xl",
          "[&_::highlight(note-source)]:bg-brand-accent/25 [&_::highlight(note-source)]:text-foreground",
          "[&_mark]:rounded-xs dark:[&_mark]:bg-(--amber-dark-highlight)",
        )}
        data-size={size}
      >
        {content}
      </div>
    </>
  );
}

function PdfPassage({
  ref,
  body,
  marks,
  material,
  onEditNote,
  size,
  layout,
  onError,
}: PassageProps & { layout: PdfLayout; onError: () => void }) {
  const { notes, selectedSectionIndex } = material;
  // 缩放时只更新画布和页边位置，复用各文字片段与标记的交集。
  const content = useMemo(() => pdfText(body, layout, marks), [body, layout, marks]);
  const margin = useMemo(
    () => pdfNoteMargin(layout, body, notes, selectedSectionIndex, onEditNote),
    [body, layout, notes, selectedSectionIndex, onEditNote],
  );
  return (
    <PdfPage
      layout={layout}
      zoom={Number.parseInt(size, 10) / 100}
      margin={margin}
      onError={onError}
    >
      <div
        ref={ref}
        data-passage="pdf"
        className={cn(
          "selection:bg-brand-accent/30 absolute inset-0 leading-none text-transparent selection:text-transparent",
          "[&_::highlight(note-source)]:bg-brand-accent/30 [&_::highlight(note-source)]:text-transparent",
          "[&_mark]:bg-(--amber-200)/55 [&_u]:underline-offset-2",
        )}
      >
        {content}
      </div>
    </PdfPage>
  );
}

export function ReadingText({ pdf, enabled, scrollRef, onNote, ...props }: ReadingProps) {
  const passage = useRef<HTMLDivElement>(null);
  const [renderFailed, setRenderFailed] = useState(false);
  // 传给画布的错误处理函数保持稳定，打开侧栏时无需取消正在进行的绘制。
  const fallback = useCallback(() => setRenderFailed(true), []);
  if (pdf === "pending") {
    return (
      <p role="status" data-pdf-loading className="text-muted-foreground text-sm">
        正在打开 PDF 原页…
      </p>
    );
  }

  const layout = !renderFailed && typeof pdf === "object" ? pdf : undefined;
  return (
    <>
      {layout ? (
        <PdfPassage {...props} ref={passage} layout={layout} onError={fallback} />
      ) : (
        <TextPassage {...props} ref={passage} unavailable={Boolean(pdf)} />
      )}
      {enabled ? (
        <SelectionTools
          key={layout ? "pdf" : "text"}
          passage={passage}
          scrollRef={scrollRef}
          marks={props.marks}
          material={props.material}
          onNote={onNote}
        />
      ) : null}
    </>
  );
}
