import type { PdfLayout } from "@pageloop/reader/pdf";
import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { cn } from "@pageloop/ui/lib/utils";
import {
  Fragment,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { pdfNoteMargin } from "./pdf-note-margin";
import { type PageView, PdfPage } from "./pdf-page";
import {
  currentNote,
  type LibraryMaterial,
  type ReadingNote,
  useReaderStore,
} from "./reader-store";
import { isMarked, type MarkKind, markedRuns, type TextMarks, type TextRange } from "./text-marks";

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

function selectedText(element: HTMLElement) {
  const selection = document.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) {
    return null;
  }
  const range = selection.getRangeAt(0);
  if (!element.contains(range.commonAncestorContainer)) {
    return null;
  }
  const text = range.toString();
  if (!text.trim()) {
    return null;
  }

  const before = document.createRange();
  before.selectNodeContents(element);
  before.setEnd(range.startContainer, range.startOffset);
  const offset = before.toString().length;
  return {
    range,
    start: offset + text.length - text.trimStart().length,
    end: offset + text.trimEnd().length,
  };
}

type ReadingProps = {
  body: string;
  marks: TextMarks;
  material: LibraryMaterial;
  onEditNote: EditNote;
  size: string;
  pdf: PageView | undefined;
  scrollRef: RefObject<HTMLElement | null>;
  onNote: (range: TextRange) => void;
  enabled: boolean;
};

type SelectionProps = {
  material: LibraryMaterial;
  marks: TextMarks;
  range: TextRange;
  onApply: (action: MarkKind | "note") => void;
};

const selectionButton =
  "border-0 bg-transparent px-2 font-normal not-disabled:not-aria-disabled:hover:bg-accent-soft not-disabled:not-aria-disabled:hover:text-brand-accent";

function SelectionActions({ material, marks, range, onApply }: SelectionProps) {
  return (
    <>
      <Button
        type="button"
        variant="tool"
        className={selectionButton}
        onClick={() => onApply("highlight")}
      >
        {isMarked(marks, "highlight", range) ? "取消高亮" : "高亮"}
      </Button>
      <Button
        type="button"
        variant="tool"
        className={selectionButton}
        onClick={() => onApply("underline")}
      >
        {isMarked(marks, "underline", range) ? "取消下划线" : "下划线"}
      </Button>
      <Button
        type="button"
        variant="tool"
        className={selectionButton}
        aria-haspopup="dialog"
        onClick={() => onApply("note")}
      >
        {currentNote(material, range) ? "编辑笔记" : "记笔记"}
      </Button>
    </>
  );
}

function positionTools(menu: HTMLElement, scroll: HTMLElement, range: Range) {
  const bounds = scroll.getBoundingClientRect();
  const right = bounds.left + scroll.clientWidth;
  const bottom = bounds.top + scroll.clientHeight;
  const lines = Array.from(range.getClientRects()).filter(
    (line) =>
      line.width > 0 &&
      line.height > 0 &&
      line.right > bounds.left &&
      line.left < right &&
      line.bottom > bounds.top &&
      line.top < bottom,
  );
  const first = lines[0];
  const last = lines.at(-1);
  menu.hidden = !first;
  if (!first || !last) {
    return;
  }
  // 上方放不下时，避开整段选区，贴着最后一行显示。
  const above = first.top - bounds.top - menu.offsetHeight - 8;
  const below = last.bottom - bounds.top + 8;
  const anchor = above >= 4 ? first : last;
  // 放大 PDF 后可能只露出一段选区，按仍可见的部分居中。
  const center = (Math.max(anchor.left, bounds.left) + Math.min(anchor.right, right)) / 2;
  const left = center - bounds.left - menu.offsetWidth / 2;
  const top = above >= 4 ? above : Math.min(below, scroll.clientHeight - menu.offsetHeight - 4);
  menu.style.left = `${scroll.scrollLeft + Math.max(4, Math.min(left, scroll.clientWidth - menu.offsetWidth - 4))}px`;
  menu.style.top = `${scroll.scrollTop + Math.max(0, top)}px`;
}

export function ReadingText({
  body,
  marks,
  material,
  onEditNote,
  size,
  pdf,
  scrollRef,
  onNote,
  enabled,
}: ReadingProps) {
  const { notes, selectedSectionIndex: sectionIndex } = material;
  const passage = useRef<HTMLDivElement>(null);
  const toolbar = useRef<HTMLFieldSetElement>(null);
  const [selected, setSelected] = useState<ReturnType<typeof selectedText>>(null);
  const [renderFailed, setRenderFailed] = useState(false);
  const fallback = useCallback(() => setRenderFailed(true), []);
  const layout = !renderFailed && typeof pdf === "object" ? pdf : undefined;
  const toggle = useReaderStore((state) => state.toggleTextMark);
  const content = useMemo(
    () =>
      layout
        ? pdfText(body, layout, marks)
        : paragraphs(body, marks, noteButtons(body, notes, sectionIndex, onEditNote)),
    [body, layout, marks, notes, sectionIndex, onEditNote],
  );
  const margin = useMemo(
    () => (layout ? pdfNoteMargin(layout, body, notes, sectionIndex, onEditNote) : null),
    [body, layout, notes, sectionIndex, onEditNote],
  );

  useEffect(() => {
    if (!enabled) {
      setSelected(null);
      return;
    }
    let dragging = false;
    function update() {
      if (!dragging && passage.current) {
        setSelected(selectedText(passage.current));
      }
    }
    function start(event: PointerEvent) {
      if (toolbar.current?.contains(event.target as Node)) {
        return;
      }
      dragging = event.pointerType === "mouse" && event.button === 0;
      setSelected(null);
    }
    function finish() {
      dragging = false;
      update();
    }
    document.addEventListener("selectionchange", update);
    document.addEventListener("pointerdown", start);
    document.addEventListener("pointerup", finish);
    document.addEventListener("pointercancel", finish);
    return () => {
      document.removeEventListener("selectionchange", update);
      document.removeEventListener("pointerdown", start);
      document.removeEventListener("pointerup", finish);
      document.removeEventListener("pointercancel", finish);
    };
  }, [enabled]);

  useLayoutEffect(() => {
    const menu = toolbar.current;
    const scroll = scrollRef.current;
    if (!menu || !scroll || !selected) {
      return;
    }
    const { range } = selected;

    function dismissOutside(event: Event) {
      if (event.target instanceof Node && !scroll?.contains(event.target)) {
        document.getSelection()?.removeAllRanges();
        setSelected(null);
      }
    }

    const place = () => positionTools(menu, scroll, range);
    function keyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) {
        return;
      }
      if (
        event.key === "Tab" &&
        !event.shiftKey &&
        !menu?.hidden &&
        (document.activeElement === document.body || document.activeElement === scroll)
      ) {
        event.preventDefault();
        menu?.querySelector("button")?.focus({ preventScroll: true });
      }
      if (event.key === "Escape") {
        event.preventDefault();
        document.getSelection()?.removeAllRanges();
        scroll?.focus({ preventScroll: true });
        setSelected(null);
      }
    }
    place();
    const resize = new ResizeObserver(place);
    resize.observe(scroll);
    scroll.addEventListener("scroll", place);
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    // 划词时焦点可能还在作答反馈中。先处理 Escape，避免同时收起练习栏。
    document.addEventListener("keydown", keyDown, true);
    return () => {
      resize.disconnect();
      scroll.removeEventListener("scroll", place);
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
      document.removeEventListener("keydown", keyDown, true);
    };
  }, [scrollRef, selected]);

  function apply(action: MarkKind | "note") {
    if (!selected) {
      return;
    }
    const { start, end } = selected;
    setSelected(null);
    document.getSelection()?.removeAllRanges();
    if (action === "note") {
      onNote({ start, end });
    } else {
      toggle(action, { start, end });
      scrollRef.current?.focus({ preventScroll: true });
    }
  }

  if (pdf === "pending") {
    return (
      <p role="status" data-pdf-loading className="text-muted-foreground text-sm">
        正在打开 PDF 原页…
      </p>
    );
  }

  return (
    <>
      {layout ? (
        <PdfPage
          layout={layout}
          zoom={Number.parseInt(size, 10) / 100}
          margin={margin}
          onError={fallback}
        >
          <div
            ref={passage}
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
      ) : (
        <>
          {pdf ? (
            <p role="status" className="text-muted-foreground mb-3 text-sm">
              无法绘制 PDF 原页。{body.trim() ? "已显示提取的正文。" : "本页没有可提取的文字。"}
            </p>
          ) : null}
          <div
            ref={passage}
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
      )}
      {enabled && selected ? (
        <fieldset
          ref={toolbar}
          aria-label="阅读标注"
          className="bg-background border-control-border absolute z-40 w-max rounded-lg border p-1 shadow-md select-none"
          onMouseDown={(event) => event.preventDefault()}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) {
              setSelected(null);
            }
          }}
        >
          <SelectionActions material={material} marks={marks} range={selected} onApply={apply} />
        </fieldset>
      ) : null}
    </>
  );
}
