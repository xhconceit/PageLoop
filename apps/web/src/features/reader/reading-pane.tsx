import type { QuizQuestion } from "@pageloop/quiz";
import type { Textbook } from "@pageloop/reader";
import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { Pager } from "@pageloop/ui/components/pager";
import { cn } from "@pageloop/ui/lib/utils";
import { type FocusEventHandler, type Ref, useCallback, useRef, useState } from "react";
import type { LibraryMaterial, ReadingNote } from "../../state/material";
import { currentMaterial, currentNote } from "../../state/selectors";
import { useStudyStore } from "../../state/study-store";
import { emptyMarks, type TextRange } from "../../state/text-marks";
import { readingGutter, studyScroll } from "../../study/study-styles";
import type { NoteRequest } from "../notes/note-dialog";
import { initialSize, ReadingToolbar } from "./navigation/reading-toolbar";
import { usePageSwipe } from "./navigation/use-page-swipe";
import { type ReadingHandle, useReadingSource } from "./navigation/use-reading-source";
import { PdfCanvasLayer, PdfPageBuffer } from "./pdf/pdf-page-buffer";
import type { PdfDisplay } from "./pdf/use-pdf-display";
import { usePdfPage } from "./pdf/use-pdf-page";
import { PdfAreas } from "./selection/pdf-areas";
import { ReadingText } from "./text/reading-text";

type ReadingProps = {
  pdfDisplay: PdfDisplay | undefined;
  material: Pick<LibraryMaterial, "id" | "book" | "selectedSectionIndex">;
  section: Textbook["sections"][number];
  ref: Ref<ReadingHandle>;
  onBlur: FocusEventHandler<HTMLElement>;
  question: QuizQuestion | undefined;
  onLocate: () => void;
  returnNumber: number | null;
  onReturn: (number: number) => void;
  editingNote: boolean;
  onOpenNote: (request: NoteRequest) => void;
};

function useReadingView(
  { book, selectedSectionIndex }: ReadingProps["material"],
  display: PdfDisplay | undefined,
) {
  const original = display !== undefined && display.mode !== "text";
  const pageView = usePdfPage(
    display ? book.originalFile : undefined,
    original ? selectedSectionIndex + 1 : undefined,
  );
  const [font, setFont] = useState(() => initialSize(false));
  const [zoom, setZoom] = useState(() => initialSize(true));
  return {
    original,
    night: display?.night ?? false,
    effect: display?.effect ?? "none",
    pageView,
    previewFile: original && pageView !== "failed" ? book.originalFile : undefined,
    size: original ? zoom : font,
    onSizeChange: original ? setZoom : setFont,
  };
}

export function ReadingPane({
  pdfDisplay,
  material,
  section,
  ref,
  onBlur,
  question,
  onLocate,
  returnNumber,
  onReturn,
  editingNote,
  onOpenNote,
}: ReadingProps) {
  const { book, selectedSectionIndex: index } = material;
  const notes = useStudyStore((state) => currentMaterial(state)?.notes);
  const marks = useStudyStore((state) => currentMaterial(state)?.marks[index] ?? emptyMarks);
  const noteSource = { notes: notes ?? [], selectedSectionIndex: index };
  const pdf = Boolean(pdfDisplay);
  const { original, night, effect, pageView, previewFile, size, onSizeChange } = useReadingView(
    material,
    pdfDisplay,
  );
  const fullPage = pdfDisplay?.mode === "fit";
  const unit = pdf ? "页" : "节";
  const selectSection = useStudyStore((state) => state.selectSection);
  const [pdfTools, setPdfTools] = useState<HTMLSpanElement | null>(null);
  const noteButton = useRef<HTMLButtonElement>(null);
  const pageKey = `${section.startLine}-${original ? "page" : "text"}`;
  const { connectText, textRef, passage, notice, locate } = useReadingSource(
    ref,
    pageKey,
    section.body,
    pageView,
    material,
  );
  const {
    viewport,
    track,
    preview,
    arrivalRef,
    motion,
    onPageChange,
    enabled: swipe,
  } = usePageSwipe(textRef, {
    file: previewFile,
    mode: pdfDisplay?.mode,
    effect,
    size,
    editingNote,
    index,
    total: book.sections.length,
    selectSection,
  });

  const editNote = useCallback(
    (note: ReadingNote, trigger: HTMLButtonElement) => {
      onOpenNote({ note, trigger });
    },
    [onOpenNote],
  );

  function openNote(range: TextRange | null) {
    const note = currentNote(noteSource, range);
    const trigger = range ? textRef.current : noteButton.current;
    onOpenNote(note ? { note, trigger } : { range, trigger });
  }

  const showNotice =
    returnNumber !== null &&
    question?.number === returnNumber &&
    section.startLine === question.sectionStartLine;

  return (
    <section
      id="reading-pane"
      onBlur={onBlur}
      aria-label="教材阅读"
      className="bg-background md-plus:w-51/100 md-plus:group-data-[collapsed=right]/panes:w-full md-plus:group-data-[collapsed=left]/panes:invisible md-plus:motion-safe:transition-[width] md-plus:motion-safe:duration-210 md-plus:motion-safe:ease-layout absolute inset-y-0 left-0 flex min-h-0 w-full min-w-0 flex-col"
    >
      <ReadingToolbar
        material={material}
        pdfDisplay={pdfDisplay}
        size={size}
        onSizeChange={onSizeChange}
        pdfTools={setPdfTools}
        onSectionStart={() => locate()}
      />
      <div ref={viewport} className="relative min-h-0 flex-1 overflow-clip">
        <div ref={track} className="relative isolate flex h-full flex-col">
          <section
            ref={connectText}
            aria-label="教材正文"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: 教材独立滚动，需要允许键盘聚焦后翻阅。
            tabIndex={0}
            className={cn(
              studyScroll,
              readingGutter,
              "bg-background relative min-h-0 flex-1 overflow-y-auto overscroll-contain has-data-pdf-margin:pe-10",
              swipe && "touch-pan-y touch-pinch-zoom",
            )}
          >
            <PdfPageBuffer
              index={index}
              arrivalRef={arrivalRef}
              slideRef={motion}
              scrollRef={textRef}
              enabled={original && pageView !== "failed"}
              night={night}
            >
              <article
                key={pageKey}
                aria-labelledby="section-title"
                className={cn(
                  original ? "py-4" : "mx-auto max-w-2xl pt-5 pb-8 wrap-anywhere",
                  fullPage && "h-full",
                )}
              >
                <ReadingHeading material={material} section={section} />
                <ReadingText
                  pdf={pageView}
                  pdfDisplay={pdfDisplay}
                  body={section.body}
                  images={section.images}
                  originalFile={book.originalFile}
                  pdfOverlay={
                    original && pdfTools ? (
                      <PdfAreas toolbar={pdfTools} material={noteSource} onOpenNote={onOpenNote} />
                    ) : null
                  }
                  marks={marks}
                  material={noteSource}
                  onEditNote={editNote}
                  scrollRef={textRef}
                  passage={passage}
                  size={size}
                  enabled={!editingNote}
                  onNote={openNote}
                />
              </article>
            </PdfPageBuffer>
          </section>
          <PdfCanvasLayer ref={preview} night={night} preview={noteSource} />
        </div>
      </div>
      {showNotice && notice ? (
        <p
          role="status"
          className={`${readingGutter} text-muted-foreground pb-2 text-xs font-normal`}
        >
          {notice}已定位到本{unit}开头。
        </p>
      ) : null}
      <footer
        className={`${readingGutter} border-control-border @container flex min-h-12 shrink-0 items-center gap-1 border-t`}
      >
        <div className="flex flex-1">
          <Button
            ref={noteButton}
            type="button"
            variant="tool"
            aria-haspopup="dialog"
            className="hover:bg-accent-soft hover:text-brand-accent h-11 border-0 bg-transparent px-1.5 font-normal @max-xs:px-0"
            onClick={() => openNote(null)}
          >
            <Icon name="pencil-line" size="sm" className="@max-xs:hidden" />
            {currentNote(noteSource, null) ? "编辑笔记" : "记笔记"}
          </Button>
        </div>
        <Pager
          repeatOnHold
          aria-label={pdf ? "教材页码" : "教材小节"}
          className="**:data-[slot=button]:bg-practice-surface shrink-0 @max-sm:gap-1 pointer-coarse:**:data-[slot=button]:size-8"
          page={index + 1}
          total={book.sections.length}
          onPageChange={onPageChange}
          labels={{
            previous: `上一${unit}`,
            next: `下一${unit}`,
            status: (page, total) => `${page} / ${total} ${unit}`,
          }}
        />
        <div className="flex flex-1 justify-end">
          <QuestionLink
            question={question}
            returnNumber={returnNumber}
            onReturn={onReturn}
            onLocate={onLocate}
          />
        </div>
      </footer>
    </section>
  );
}

function ReadingHeading({ material, section }: Pick<ReadingProps, "material" | "section">) {
  const { book, selectedSectionIndex: index } = material;
  const pdf = book.format === "PDF";
  const parentNumber = section.title.match(/^(\d+(?:\.\d+)+)\.\d+\s/)?.[1];
  const parent = parentNumber
    ? book.sections.findLast(
        (item, i) => i < index && item.title.split(/\s/, 1)[0] === parentNumber,
      )
    : undefined;
  return (
    <>
      {!pdf ? (
        <p className="text-muted-foreground text-xs font-normal tabular-nums">
          {parent?.title ?? `第 ${index + 1} 节`}
        </p>
      ) : null}
      <h1
        id="section-title"
        className={
          pdf
            ? "sr-only"
            : "mt-1.5 mb-2.5 font-serif text-2xl leading-snug font-semibold tracking-wide text-balance"
        }
      >
        {section.title}
      </h1>
    </>
  );
}

function QuestionLink({
  question,
  returnNumber,
  onReturn,
  onLocate,
}: Pick<ReadingProps, "question" | "returnNumber" | "onReturn" | "onLocate">) {
  if (returnNumber !== null) {
    return (
      <Button
        type="button"
        variant="link"
        size="sm"
        className="h-11 px-1 @max-xs:px-0"
        onClick={() => onReturn(returnNumber)}
      >
        <span>
          回第 {returnNumber} 题<span className="@max-sm:hidden">重答</span>
        </span>
      </Button>
    );
  }
  if (!question) {
    return null;
  }
  return (
    <Button
      type="button"
      variant="link"
      size="sm"
      aria-label="定位到当前题目出处"
      className="dark:text-muted-foreground dark:hover:text-foreground h-11 px-1 font-normal @max-xs:px-0"
      onClick={onLocate}
    >
      <span>
        定位<span className="@max-sm:hidden">到当前题目</span>出处
      </span>
    </Button>
  );
}
