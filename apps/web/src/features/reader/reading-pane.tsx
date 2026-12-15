import type { QuizQuestion } from "@pageloop/quiz";
import type { Textbook } from "@pageloop/reader";
import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { Pager } from "@pageloop/ui/components/pager";
import { type Ref, useCallback, useImperativeHandle, useRef, useState } from "react";
import type { NoteRequest } from "../notes/note-dialog";
import { questionSource } from "./question-source";
import {
  currentNote,
  emptyMarks,
  type LibraryMaterial,
  type ReadingNote,
  useReaderStore,
} from "./reader-store";
import { locateSource } from "./reading-source";
import { ReadingText } from "./reading-text";
import { initialSize, ReadingToolbar } from "./reading-toolbar";
import { retainScrollPosition } from "./retain-scroll-position";
import { readingGutter, studyScroll } from "./study-styles";
import type { TextRange } from "./text-marks";
import { usePdfPage } from "./use-pdf-page";

export type ReadingHandle = {
  focus: () => void;
  locate: (range?: TextRange | null) => void;
  locateQuestion: (question: QuizQuestion) => void;
};

type ReadingProps = {
  material: Pick<LibraryMaterial, "book" | "selectedSectionIndex">;
  section: Textbook["sections"][number];
  ref: Ref<ReadingHandle>;
  question: QuizQuestion | undefined;
  onLocate: () => void;
  returnNumber: number | null;
  onReturn: (number: number) => void;
  editingNote: boolean;
  onOpenNote: (request: NoteRequest) => void;
};

export function ReadingPane({
  material,
  section,
  ref,
  question,
  onLocate,
  returnNumber,
  onReturn,
  editingNote,
  onOpenNote,
}: ReadingProps) {
  const { book, selectedSectionIndex: index } = material;
  const notes = useReaderStore((state) => state.materials[0]?.notes);
  const marks = useReaderStore((state) => state.materials[0]?.marks[index] ?? emptyMarks);
  const noteSource = { notes: notes ?? [], selectedSectionIndex: index };
  const pdf = book.format === "PDF";
  const pageView = usePdfPage(book.originalPdf, index + 1);
  const unit = pdf ? "页" : "节";
  const parentNumber = section.title.match(/^(\d+(?:\.\d+)+)\.\d+\s/)?.[1];
  const parent = parentNumber
    ? book.sections.findLast(
        (item, i) => i < index && item.title.split(/\s/, 1)[0] === parentNumber,
      )
    : undefined;
  const selectSection = useReaderStore((state) => state.selectSection);
  const [size, setSize] = useState(() => initialSize(pdf));
  const noteButton = useRef<HTMLButtonElement>(null);
  const textRef = useRef<HTMLElement | null>(null);
  const position = useRef({ top: 0 });
  const [notice, setNotice] = useState<string | null>(null);
  const clearSource = useRef<(() => void) | undefined>(undefined);
  const connectText = useCallback((element: HTMLElement | null) => {
    textRef.current = element;
    const release = retainScrollPosition(element, position.current);
    return () => {
      clearSource.current?.();
      clearSource.current = undefined;
      release?.();
      textRef.current = null;
    };
  }, []);

  const locate = useCallback((range?: TextRange | null) => {
    clearSource.current?.();
    setNotice(null);
    if (textRef.current) {
      clearSource.current = locateSource(textRef.current, position.current, range);
    }
  }, []);
  useImperativeHandle(
    ref,
    () => ({
      focus: () => textRef.current?.focus({ preventScroll: true }),
      locate,
      locateQuestion(target) {
        const source = questionSource(section.body, target.quote);
        locate(source.range);
        if (source.notice) {
          setNotice(source.notice);
        }
      },
    }),
    [locate, section.body],
  );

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
      aria-label="教材阅读"
      className="bg-background md-plus:w-51/100 md-plus:group-data-[collapsed=right]/panes:w-full md-plus:group-data-[collapsed=left]/panes:invisible md-plus:motion-safe:transition-[width] md-plus:motion-safe:duration-210 md-plus:motion-safe:ease-layout absolute inset-y-0 left-0 flex min-h-0 w-full min-w-0 flex-col"
    >
      <ReadingToolbar
        material={material}
        size={size}
        onSizeChange={setSize}
        onSectionStart={() => locate()}
      />
      <section
        key={section.startLine}
        ref={connectText}
        aria-label="教材正文"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: 教材独立滚动，需要允许键盘聚焦后翻阅。
        tabIndex={0}
        className={`${studyScroll} ${readingGutter} relative min-h-0 flex-1 overflow-y-auto overscroll-contain has-data-pdf-margin:pe-10`}
      >
        <article
          aria-labelledby="section-title"
          className={pdf ? "py-4" : "mx-auto max-w-2xl pt-5 pb-8 wrap-anywhere"}
        >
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
          <ReadingText
            pdf={pageView}
            body={section.body}
            marks={marks}
            material={noteSource}
            onEditNote={editNote}
            scrollRef={textRef}
            size={size}
            enabled={!editingNote}
            onNote={openNote}
          />
        </article>
      </section>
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
          aria-label={pdf ? "教材页码" : "教材小节"}
          className="[&>button]:bg-practice-surface text-md shrink-0 @max-sm:gap-1 @max-sm:text-xs @max-sm:leading-loose @max-sm:font-normal [&>button]:size-8.5 @max-sm:[&>button]:size-7"
          page={index + 1}
          total={book.sections.length}
          onPageChange={(page) => selectSection(page - 1)}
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
