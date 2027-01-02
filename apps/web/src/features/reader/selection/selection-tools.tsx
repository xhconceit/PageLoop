import { Button } from "@pageloop/ui/components/button";
import { useOverlayTouchGuard } from "@pageloop/ui/hooks/use-overlay-touch-guard";
import { type Ref, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { NoteSource } from "../../../data/state/material";
import { currentNote } from "../../../data/state/selectors";
import { useStudyStore } from "../../../data/state/study-store";
import {
  isMarked,
  type MarkKind,
  type TextMarks,
  type TextRange,
} from "../../../data/state/text-marks";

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

type SelectionProps = {
  ref: Ref<HTMLButtonElement>;
  material: NoteSource;
  marks: TextMarks;
  range: TextRange;
  onApply: (action: MarkKind | "note") => void;
};

const selectionButton =
  "border-0 bg-transparent px-2 font-normal not-disabled:not-aria-disabled:hover:bg-accent-soft not-disabled:not-aria-disabled:hover:text-brand-accent";

function SelectionActions({ ref, material, marks, range, onApply }: SelectionProps) {
  return (
    <>
      <Button
        ref={ref}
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

type ToolsProps = {
  passage: RefObject<HTMLDivElement | null>;
  scrollRef: RefObject<HTMLElement | null>;
  material: NoteSource;
  marks: TextMarks;
  onNote: (range: TextRange) => void;
};

function useTextSelection(
  passage: ToolsProps["passage"],
  toolbar: RefObject<HTMLFieldSetElement | null>,
) {
  const [selected, setSelected] = useState<ReturnType<typeof selectedText>>(null);

  useEffect(() => {
    let dragging = false;
    function update() {
      if (!dragging && passage.current) {
        setSelected(selectedText(passage.current));
      }
    }
    function start(event: PointerEvent) {
      if (event.target instanceof Node && toolbar.current?.contains(event.target)) {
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
  }, [passage, toolbar]);

  return { selected, setSelected };
}

export function SelectionTools({ passage, scrollRef, material, marks, onNote }: ToolsProps) {
  const touchGuard = useOverlayTouchGuard();
  const toolbar = useRef<HTMLFieldSetElement>(null);
  const firstAction = useRef<HTMLButtonElement>(null);
  const { selected, setSelected } = useTextSelection(passage, toolbar);
  const toggle = useStudyStore((state) => state.toggleTextMark);

  // 按选区实际位置放置工具栏，避免先在正文起点闪现。
  useLayoutEffect(() => {
    const menu = toolbar.current;
    const scroll = scrollRef.current;
    if (!menu || !scroll || !selected) {
      return;
    }
    const place = () => positionTools(menu, scroll, selected.range);
    place();
    const resize = new ResizeObserver(place);
    resize.observe(scroll);
    scroll.addEventListener("scroll", place);
    return () => {
      resize.disconnect();
      scroll.removeEventListener("scroll", place);
    };
  }, [scrollRef, selected]);

  useEffect(() => {
    const menu = toolbar.current;
    const scroll = scrollRef.current;
    if (!menu || !scroll || !selected) {
      return;
    }
    function dismissOutside(event: Event) {
      if (event.target instanceof Node && !scroll?.contains(event.target)) {
        document.getSelection()?.removeAllRanges();
        setSelected(null);
      }
    }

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
        firstAction.current?.focus({ preventScroll: true });
      }
      if (event.key === "Escape") {
        event.preventDefault();
        document.getSelection()?.removeAllRanges();
        scroll?.focus({ preventScroll: true });
        setSelected(null);
      }
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    // 划词时焦点可能还在作答反馈中。先处理 Escape，避免同时收起练习栏。
    document.addEventListener("keydown", keyDown, true);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
      document.removeEventListener("keydown", keyDown, true);
    };
  }, [scrollRef, selected, setSelected]);

  if (!selected) {
    return null;
  }

  const { start, end } = selected;
  function apply(action: MarkKind | "note") {
    setSelected(null);
    document.getSelection()?.removeAllRanges();
    if (action === "note") {
      onNote({ start, end });
    } else {
      toggle(action, { start, end });
      scrollRef.current?.focus({ preventScroll: true });
    }
  }

  return (
    <fieldset
      {...touchGuard}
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
      <SelectionActions
        ref={firstAction}
        material={material}
        marks={marks}
        range={selected}
        onApply={apply}
      />
    </fieldset>
  );
}
