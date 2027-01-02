import { cn } from "@pageloop/ui/lib/utils";
import {
  createContext,
  type ReactNode,
  type Ref,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useRef,
} from "react";
import type { NoteSource } from "../../../data/state/material";
import { readingGutter } from "../../../shared/study/study-styles";
import type { PageArrival, PageSlide } from "./use-page-slide";

export const PreviousPage = createContext<((canvas: HTMLCanvasElement | null) => void) | null>(
  null,
);

type CanvasProps = {
  ref: Ref<HTMLDivElement>;
  night: boolean;
  preview?: NoteSource;
};

export function PdfCanvasLayer({ ref, night, preview }: CanvasProps) {
  function hasMargin(step: number) {
    return preview?.notes.some(
      (note) =>
        note.sectionIndex === preview.selectedSectionIndex + step && (note.area || note.range),
    );
  }

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className={cn(
        "bg-background absolute inset-0 overflow-hidden select-none empty:hidden [&_canvas]:absolute [&_canvas]:shadow-sm",
        preview
          ? [
              readingGutter,
              "ring-control-border pointer-events-none z-10 py-4 ring-1 data-[side=outgoing]:-z-1",
            ]
          : "z-1",
        hasMargin(1) && "data-[side=next]:pe-10",
        hasMargin(-1) && "data-[side=previous]:pe-10",
        night && "[&_canvas]:contrast-85 [&_canvas]:hue-rotate-180 [&_canvas]:invert",
      )}
    />
  );
}

type Props = {
  index: number;
  arrivalRef: RefObject<PageArrival | null>;
  slideRef: RefObject<PageSlide | null>;
  scrollRef: RefObject<HTMLElement | null>;
  enabled: boolean;
  night: boolean;
  children: ReactNode;
};

export function PdfPageBuffer({
  index,
  arrivalRef,
  slideRef,
  scrollRef,
  enabled,
  night,
  children,
}: Props) {
  const buffer = useRef<HTMLDivElement>(null);
  // 横滑结束时预览已在正中。保留它直到同一页的高清画布就绪，避免闪回离开的页面。
  useLayoutEffect(() => {
    const frame = arrivalRef.current;
    arrivalRef.current = null;
    if (frame?.index === index) {
      buffer.current?.replaceChildren(frame.canvas);
    }
  }, [arrivalRef, index]);

  const keep = useCallback(
    (canvas: HTMLCanvasElement | null) => {
      const host = buffer.current;
      const scroll = scrollRef.current;
      if (!host || !scroll) {
        return;
      }
      if (!canvas) {
        const previous = host.firstElementChild;
        if (previous instanceof HTMLCanvasElement) {
          slideRef.current?.enter(scroll, previous);
        }
        host.replaceChildren();
        return;
      }
      // 仅移动 PDF.js 已画好的画布，不复制位图，也不保留旧页文字层和可点击的标注。
      // 换页会重置滚动位置，按离开时的可见位置保留原图。
      const bounds = canvas.getBoundingClientRect();
      const viewport = scroll.getBoundingClientRect();
      canvas.style.left = `${bounds.left - viewport.left}px`;
      canvas.style.top = `${bounds.top - viewport.top}px`;
      canvas.style.width = `${bounds.width}px`;
      canvas.style.height = `${bounds.height}px`;
      host.replaceChildren(canvas);
    },
    [scrollRef, slideRef],
  );

  return (
    <PreviousPage value={keep}>
      {children}
      {enabled ? <PdfCanvasLayer ref={buffer} night={night} /> : null}
    </PreviousPage>
  );
}
