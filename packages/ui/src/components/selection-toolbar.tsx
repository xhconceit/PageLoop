import { autoUpdate, flip, hide, inline, offset, shift, useFloating } from "@floating-ui/react-dom";
import { Portal, Toolbar } from "radix-ui";
import { useCallback, useEffect, useMemo, useState, type RefObject } from "react";
import { hidePointerFocus } from "../lib/pointer-focus";
import { cn } from "../lib/utils";

const actions = [
  { value: "highlight", label: "高亮" },
  { value: "underline", label: "下划线" },
  { value: "note", label: "记笔记" },
  { value: "copy", label: "复制" },
] as const;

type SelectionAction = (typeof actions)[number]["value"];
type SelectionToolbarProps = {
  targetRef: RefObject<HTMLElement | null>;
  onAction: (action: SelectionAction, range: Range) => void;
  className?: string;
};

function selectedRange(target: HTMLElement) {
  const selection = target.ownerDocument.getSelection();
  if (!selection || selection.rangeCount !== 1 || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  return target.contains(range.commonAncestorContainer) && range.toString().trim() ? range : null;
}

function SelectionToolbar({ targetRef, onAction, className }: SelectionToolbarProps) {
  const [range, setRange] = useState<Range | null>(null);
  // 保留各行选区的矩形，跨行时仍能贴近首行或末行，并在视口边缘翻转。
  const reference = useMemo(() => range && ({
    contextElement: targetRef.current ?? undefined,
    getBoundingClientRect: () => range.getBoundingClientRect(),
    getClientRects: () => range.getClientRects(),
  }), [range, targetRef]);
  const { refs, floatingStyles, middlewareData, isPositioned } = useFloating({
    open: range !== null,
    elements: { reference },
    placement: "top",
    strategy: "fixed",
    middleware: [inline(), offset(8), flip({ padding: 8 }), shift({ padding: 8 }), hide()],
    whileElementsMounted: autoUpdate,
  });
  const toolbar = refs.floating;

  useEffect(() => {
    const target = targetRef.current;
    if (!target) return;
    const doc = target.ownerDocument;
    let dragging = false;

    const readSelection = () => {
      if (dragging || toolbar.current?.contains(doc.activeElement)) return;
      setRange(selectedRange(target)?.cloneRange() ?? null);
    };
    const startSelection = (event: PointerEvent) => {
      if (toolbar.current?.contains(event.target as Node)) return;
      dragging = target.contains(event.target as Node) && event.button === 0;
      setRange(null);
    };
    function endSelection() {
      if (!dragging) return;
      dragging = false;
      readSelection();
    }
    const leaveReadingArea = (event: FocusEvent) => {
      const next = event.target as Node;
      if (!target.contains(next) && !toolbar.current?.contains(next)) setRange(null);
    };
    const selectPassage = (event: KeyboardEvent) => {
      if (event.target !== target || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "a") return;
      event.preventDefault();
      doc.getSelection()?.selectAllChildren(target);
    };

    readSelection();
    doc.addEventListener("selectionchange", readSelection);
    doc.addEventListener("pointerdown", startSelection);
    doc.addEventListener("pointerup", endSelection);
    doc.addEventListener("pointercancel", endSelection);
    doc.addEventListener("focusin", leaveReadingArea);
    target.addEventListener("keydown", selectPassage);
    return () => {
      doc.removeEventListener("selectionchange", readSelection);
      doc.removeEventListener("pointerdown", startSelection);
      doc.removeEventListener("pointerup", endSelection);
      doc.removeEventListener("pointercancel", endSelection);
      doc.removeEventListener("focusin", leaveReadingArea);
      target.removeEventListener("keydown", selectPassage);
    };
  }, [targetRef, toolbar]);

  const dismiss = useCallback((fromPointer = false) => {
    const target = targetRef.current;
    if (target) {
      if (toolbar.current?.contains(target.ownerDocument.activeElement)) {
        target.focus({ preventScroll: true });
        if (fromPointer) hidePointerFocus(target);
      }
      if (selectedRange(target)) target.ownerDocument.getSelection()?.removeAllRanges();
    }
    setRange(null);
  }, [targetRef, toolbar]);

  useEffect(() => {
    const target = targetRef.current;
    if (!range || !target) return;
    const doc = target.ownerDocument;
    const navigate = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const inToolbar = toolbar.current?.contains(doc.activeElement);
      if (event.key === "Escape") {
        event.preventDefault();
        dismiss();
      } else if (event.key === "Tab" && inToolbar) {
        // Portal 在正文之外。从原段落继续 Tab 顺序，Shift+Tab 可返回原文。
        if (event.shiftKey) event.preventDefault();
        dismiss();
      } else if (event.key === "Tab" && !event.shiftKey && !middlewareData.hide?.referenceHidden &&
        (target.contains(doc.activeElement) || doc.activeElement === doc.body)) {
        const first = toolbar.current?.querySelector("button");
        if (first) {
          event.preventDefault();
          first.focus({ preventScroll: true });
        }
      }
    };
    doc.addEventListener("keydown", navigate);
    return () => doc.removeEventListener("keydown", navigate);
  }, [range, targetRef, toolbar, dismiss, middlewareData.hide?.referenceHidden]);

  if (!range) return null;
  return (
    <Portal.Root asChild container={targetRef.current?.ownerDocument.body}>
      <Toolbar.Root
        ref={refs.setFloating}
        aria-label="划词工具栏"
        data-slot="selection-toolbar"
        loop
        style={{ ...floatingStyles, visibility: isPositioned && !middlewareData.hide?.referenceHidden ? "visible" : "hidden" }}
        className={cn(
          "z-(--z-popover) flex w-max max-w-full flex-wrap gap-0.5 rounded-lg border p-1",
          "select-none border-control-border bg-background font-sans shadow-md dark:bg-control dark:shadow-none",
          className,
        )}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          // 保持原文选区时，焦点可能仍在正文或上一次用键盘选中的工具上。
          const focused = event.currentTarget.querySelector<HTMLElement>(":focus") ?? targetRef.current;
          if (focused) hidePointerFocus(focused);
        }}
      >
        {actions.map(({ value, label }) => (
          <Toolbar.Button
            key={value}
            type="button"
            className={cn(
              "cursor-pointer rounded-sm px-2.5 py-1.25 text-xs text-muted-foreground",
              "hover:bg-practice-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-accent",
              value === "highlight" && "bg-accent-soft text-brand-accent",
            )}
            onClick={(event) => {
              const snapshot = range.cloneRange();
              dismiss(event.detail > 0);
              onAction(value, snapshot);
            }}
          >
            {label}
          </Toolbar.Button>
        ))}
      </Toolbar.Root>
    </Portal.Root>
  );
}

export { SelectionToolbar, type SelectionAction };
