import type { PdfLayout } from "@pageloop/reader/pdf";
import { cn } from "@pageloop/ui/lib/utils";
import { type ReactNode, type Ref, useMemo } from "react";
import type { NoteSource } from "../../../data/state/material";
import { markedRuns, type TextMarks } from "../../../data/state/text-marks";
import { pdfNoteMargin } from "../selection/pdf-note-margin";
import { type EditNote, markedPart } from "../selection/text-annotations";
import { PdfPage } from "./pdf-page";
import type { PdfDisplay } from "./use-pdf-display";

// PDF 中同一行可能拆成多个字体、方向不同的片段。按原文字偏移切分标记，
// 把 PDF.js 单独返回的换行补回 DOM，跨行摘录才能与导入时的正文完全对齐。
function pdfText(body: string, layout: PdfLayout, marks: TextMarks) {
  if (!layout.runs.length) {
    return null;
  }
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

type Props = {
  ref: Ref<HTMLDivElement>;
  body: string;
  marks: TextMarks;
  material: NoteSource;
  onEditNote: EditNote;
  size: string;
  layout: PdfLayout;
  onError: () => void;
  pdfOverlay?: ReactNode;
  pdfDisplay: PdfDisplay | undefined;
  originalFile?: Blob | undefined;
};

export function PdfPassage({
  ref,
  body,
  marks,
  material,
  onEditNote,
  size,
  layout,
  onError,
  pdfOverlay,
  pdfDisplay,
  originalFile,
}: Props) {
  const { notes, selectedSectionIndex } = material;
  // 缩放时只更新画布和页边位置，复用各文字片段与标记的交集。
  const content = useMemo(() => pdfText(body, layout, marks), [body, layout, marks]);
  const margin = useMemo(
    () => pdfNoteMargin(layout, body, notes, selectedSectionIndex, onEditNote, originalFile),
    [body, layout, notes, selectedSectionIndex, onEditNote, originalFile],
  );
  return (
    <PdfPage
      layout={layout}
      zoom={pdfDisplay?.mode === "fit" ? "fit" : Number.parseInt(size, 10) / 100}
      night={pdfDisplay?.night ?? false}
      margin={margin}
      overlay={pdfOverlay}
      onError={onError}
    >
      <div
        ref={ref}
        className={cn(
          "selection:bg-brand-accent/30 absolute inset-0 leading-none text-transparent selection:text-transparent",
          "[&_::highlight(note-source)]:bg-brand-accent/30 [&_::highlight(note-source)]:text-transparent",
          "[&_mark]:bg-(--amber-200)/55 [&_u]:underline-offset-2",
          pdfDisplay?.night && "[&>span]:mix-blend-screen",
        )}
      >
        {content}
      </div>
    </PdfPage>
  );
}
