import { Progress } from "@pageloop/ui/components/progress";
import type { KeyboardEvent, Ref } from "react";
import { bookDescription } from "../../../shared/materials/material-label";
import { BookCover } from "../book-cover";
import { type CatalogEntry, readingPosition } from "./catalog-entries";

type RowProps = {
  entry: CatalogEntry;
  selected: boolean;
  ref: Ref<HTMLButtonElement>;
  columns: string;
  onSelect: () => void;
  onOpen: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
};

export function MaterialRow({
  entry,
  ref,
  columns,
  selected,
  onSelect,
  onOpen,
  onKeyDown,
}: RowProps) {
  const { material, book, label, progress } = entry;
  const { id, quiz, selectedSectionIndex } = material;
  const info = quiz
    ? `${book.format ?? "TXT"} + ${book.questionCount} 题配套题库`
    : bookDescription(book);
  const description = book.author ? `${book.author} · ${info}` : info;

  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      ref={ref}
      tabIndex={selected ? 0 : -1}
      onClick={(event) => event.currentTarget.focus()}
      onFocus={onSelect}
      onDoubleClick={onOpen}
      onKeyDown={onKeyDown}
      title={`${label} · 双击或按 Enter 打开`}
      className={`${columns} border-control-border/70 hover:bg-practice-surface aria-selected:bg-accent-soft dark:aria-selected:bg-brand-accent/15 focus-visible:outline-brand-accent aria-selected:before:bg-brand-accent relative min-h-14 w-full cursor-pointer rounded-xs border-b py-2 text-left select-none focus-visible:outline-2 focus-visible:-outline-offset-2 aria-selected:border-transparent aria-selected:before:absolute aria-selected:before:inset-y-3 aria-selected:before:left-0 aria-selected:before:w-0.75 aria-selected:before:rounded-xs`}
    >
      <span className="flex min-w-0 items-center gap-1.5 sm:gap-3">
        <BookCover id={id} title={material.materialName} miniature />
        <span className="grid min-w-0 gap-px">
          <strong className="truncate text-sm leading-snug font-semibold" title={label}>
            {label}
          </strong>
          <span className="text-muted-foreground text-xxs truncate font-normal" title={description}>
            {description}
          </span>
        </span>
      </span>
      <span className="text-muted-foreground text-xs font-normal tabular-nums">
        {quiz ? (
          <>
            <span className="sr-only sm:not-sr-only">已掌握 </span>
            {progress.mastered} / {book.questionCount} 题
            <span className="text-xxs block font-normal">已作答 {progress.completed} 题</span>
          </>
        ) : (
          "未添加"
        )}
      </span>
      <span className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-normal tabular-nums">
        <Progress
          size="sm"
          aria-label={`${label}阅读位置`}
          aria-valuetext={readingPosition(material, book)}
          value={selectedSectionIndex + 1}
          max={book.sectionCount}
          showPercentage={false}
          className="max-sm:hidden"
        />
        {readingPosition(material, book)}
      </span>
    </button>
  );
}
