import { type BookImage, illustrationLoader } from "@pageloop/reader";
import { cn } from "@pageloop/ui/lib/utils";
import { type ReactNode, type Ref, type RefObject, useCallback, useMemo, useState } from "react";
import type { NoteSource } from "../../../data/state/material";
import { markedRuns, type TextMarks, type TextRange } from "../../../data/state/text-marks";
import { pdfParagraphEnds } from "../pdf/pdf-paragraphs";
import { PdfPassage } from "../pdf/pdf-passage";
import type { PdfDisplay } from "../pdf/use-pdf-display";
import type { PageView } from "../pdf/use-pdf-page";
import { SelectionTools } from "../selection/selection-tools";
import { type EditNote, markedPart, noteButtons } from "../selection/text-annotations";
import { Illustration } from "./illustration";
import { ScannedText } from "./scanned-text";

type Pictures = { images: BookImage[]; load: ReturnType<typeof illustrationLoader> } | undefined;

// 按插图锚点拆分文字片段，不改写标记区间。图序沿用不可变原件中的顺序。
function* passageParts(body: string, marks: TextMarks, pictures: Pictures) {
  const { images = [], load } = pictures ?? {};
  let index = 0;
  function* insert(end: number, run?: ReturnType<typeof markedRuns>[number]) {
    let start = run?.start ?? end;
    let image = images[index];
    while (load && image && image.offset <= end) {
      if (run && start < image.offset) {
        yield { start, text: body.slice(start, image.offset), run };
      }
      start = image.offset;
      index++;
      yield (
        <Illustration
          key={`image-${start}-${index}`}
          image={image}
          load={load}
          label={image.alt || `插图 ${index}`}
        />
      );
      image = images[index];
    }
    if (run && start < end) {
      yield { start, text: body.slice(start, end), run };
    }
  }
  for (const run of markedRuns(body, marks)) {
    yield* insert(run.start + run.text.length, run);
  }
  yield* insert(body.length);
}

// 将换行保留为段落之间的文本节点，让 DOM 选区的偏移和原文一致。
function paragraphs(
  body: string,
  marks: TextMarks,
  buttons: Map<number, ReactNode[]>,
  pictures: Pictures,
  ends: number[] | undefined,
) {
  const blocks: ReactNode[] = [];
  const breaks = ends && new Set(ends);
  let line: ReactNode[] = [];
  function finishLine(end: number) {
    if (line.length) {
      blocks.push(
        <p
          key={end}
          className={cn(
            "data-note-source:bg-accent-soft not-first:mt-2.5",
            !breaks && "whitespace-pre-wrap",
          )}
        >
          {line}
          {buttons.get(end)}
        </p>,
      );
      line = [];
    }
  }
  for (const part of passageParts(body, marks, pictures)) {
    if (!("run" in part)) {
      line.push(part);
      continue;
    }
    for (const match of part.text.matchAll(/[^\n]+|\n/g)) {
      const offset = part.start + match.index;
      const text = match[0];
      if (text === "\n" && (!breaks || breaks.has(offset))) {
        finishLine(offset);
        blocks.push(text);
      } else {
        line.push(markedPart(text, offset, part.run));
      }
    }
  }
  finishLine(body.length);
  return blocks;
}

type PassageProps = {
  body: string;
  marks: TextMarks;
  material: NoteSource;
  onEditNote: EditNote;
  size: string;
  pdfDisplay: PdfDisplay | undefined;
  images?: BookImage[] | undefined;
  originalFile?: Blob | undefined;
};

function TextPassage({
  ref,
  body,
  marks,
  material,
  onEditNote,
  size,
  unavailable,
  images,
  originalFile,
  pdfDisplay,
}: PassageProps & { ref: Ref<HTMLDivElement>; unavailable: boolean }) {
  const { notes, selectedSectionIndex } = material;
  const reflow = pdfDisplay?.mode === "text";
  // 调整标注或笔记不重新打开压缩包，也不撤销在用的图片地址。
  const pictures = useMemo(
    () => (originalFile && images ? { images, load: illustrationLoader(originalFile) } : undefined),
    [originalFile, images],
  );
  // 字号和工具栏变化时保留段落节点，浏览器选区仍指向原文。
  const content = useMemo(() => {
    const ends = reflow ? pdfParagraphEnds(body) : undefined;
    const buttons = noteButtons(body, notes, selectedSectionIndex, onEditNote, ends);
    return paragraphs(body, marks, buttons, pictures, ends);
  }, [body, marks, notes, selectedSectionIndex, onEditNote, pictures, reflow]);
  return (
    <>
      {unavailable ? (
        <p role="status" className="text-muted-foreground mb-3 text-sm">
          无法绘制 PDF 原页。{body.trim() ? "已显示提取的正文。" : "本页没有可提取的文字。"}
        </p>
      ) : null}
      <div
        ref={ref}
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

type ReadingProps = PassageProps & {
  pdf: PageView | undefined;
  pdfOverlay?: ReactNode;
  scrollRef: RefObject<HTMLElement | null>;
  passage: RefObject<HTMLDivElement | null>;
  onNote: (range: TextRange) => void;
  enabled: boolean;
};

export function ReadingText({ pdf, enabled, scrollRef, passage, onNote, ...props }: ReadingProps) {
  const [renderFailed, setRenderFailed] = useState(false);
  // 传给画布的错误处理函数保持稳定，打开侧栏时无需取消正在进行的绘制。
  const fallback = useCallback(() => setRenderFailed(true), []);
  if (props.pdfDisplay?.mode === "text" && !props.body.trim() && props.originalFile) {
    return (
      <div ref={passage}>
        <ScannedText
          file={props.originalFile}
          pageNumber={props.material.selectedSectionIndex + 1}
          size={props.size}
        />
      </div>
    );
  }
  if (pdf === "pending") {
    return (
      <p role="status" className="text-muted-foreground text-sm">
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
