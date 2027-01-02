import { Button } from "@pageloop/ui/components/button";
import { Input } from "@pageloop/ui/components/input";
import { Progress } from "@pageloop/ui/components/progress";
import { Select } from "@pageloop/ui/components/select";
import type { KeyboardEvent } from "react";
import { nextRow } from "../../shared/hooks/use-list-focus";
import type { CatalogQuery, CatalogSort } from "../../shared/materials/catalog-view";
import { bookDescription } from "../../shared/materials/material-label";
import { BookCover } from "./book-cover";
import { type CatalogEntry, readingPosition, recentSort } from "./catalog-entries";
import type { useCatalogView } from "./use-catalog-view";

const catalogColumns =
  "grid grid-cols-4 items-center gap-x-1.25 px-1.5 xs:grid-cols-5 sm:gap-x-2.5 sm:px-3 [&>:first-child]:col-span-2 xs:[&>:first-child]:col-span-3";

type SortButtonProps = {
  field: "title" | "progress";
  sort: CatalogSort;
  onSort: (sort: CatalogSort) => void;
};

function SortButton({ field, sort, onSort }: SortButtonProps) {
  const label = field === "title" ? "资料名称" : "掌握进度";
  const active = sort.key === field;
  const ascending = active ? sort.direction === -1 : field === "title";
  const direction = sort.direction === 1 ? "升序" : "降序";
  const arrow = sort.direction === 1 ? "↑" : "↓";
  return (
    <Button
      type="button"
      variant="link"
      size="xs"
      className="text-muted-foreground aria-pressed:text-brand-accent gap-0.5 justify-self-start border-0 px-0 font-medium"
      aria-pressed={active}
      aria-label={`${label}排序${active ? `，当前${direction}` : ""}`}
      title={`按${field === "title" ? label : "已掌握题目比例"}${ascending ? "升序" : "降序"}排列`}
      onClick={() => onSort({ key: field, direction: ascending ? 1 : -1 })}
    >
      {label}
      <span aria-hidden="true">{active ? arrow : "↕"}</span>
    </Button>
  );
}

function NoResults({
  search,
  filter,
  clear,
}: {
  search: string;
  filter: CatalogQuery["filter"];
  clear: () => void;
}) {
  const noMatches = filter === "complete" ? "还没有全部掌握的资料" : "没有仍需练习的资料";
  const message = search ? "没有找到匹配的教材或题库" : noMatches;
  return (
    <div className="text-muted-foreground py-8 text-center text-sm wrap-anywhere">
      <p>{message}</p>
      {search ? <p>搜索词「{search}」</p> : null}
      <Button type="button" variant="link" onClick={clear}>
        {filter === "all" ? "清空搜索" : "清除筛选"}
      </Button>
    </div>
  );
}

type ListProps = ReturnType<typeof useCatalogView>["list"] & {
  selected: CatalogEntry | undefined;
  total: number;
  onOpen: (entry: CatalogEntry) => void;
};

export function CatalogList({
  input,
  query,
  changeQuery,
  visible,
  selected,
  onSelect,
  registerRow,
  focusRow,
  total,
  onOpen,
}: ListProps) {
  return (
    <section aria-labelledby="catalog-title">
      <CatalogControls
        input={input}
        query={query}
        changeQuery={changeQuery}
        count={visible.length}
        total={total}
        onFocusRow={selected ? () => focusRow(selected.material.id) : undefined}
        onOpen={selected ? () => onOpen(selected) : undefined}
      />
      {selected ? (
        <CatalogResults
          visible={visible}
          selected={selected}
          registerRow={registerRow}
          focusRow={focusRow}
          onSelect={onSelect}
          onOpen={onOpen}
        />
      ) : (
        <NoResults
          search={query.search.trim()}
          filter={query.filter}
          clear={() => {
            changeQuery({ search: "", filter: "all" });
            input.current?.focus();
          }}
        />
      )}
    </section>
  );
}

function ignoreListKey(event: KeyboardEvent) {
  return (
    event.defaultPrevented ||
    event.nativeEvent.isComposing ||
    event.nativeEvent.keyCode === 229 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  );
}

type ControlsProps = Pick<ListProps, "input" | "query" | "changeQuery" | "total"> & {
  count: number;
  onFocusRow: (() => void) | undefined;
  onOpen: (() => void) | undefined;
};

function CatalogControls({
  input,
  query,
  changeQuery,
  count,
  total,
  onFocusRow,
  onOpen,
}: ControlsProps) {
  const { search, filter, sort } = query;

  function onSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (ignoreListKey(event)) {
      return;
    }
    if (event.key === "Escape" && search) {
      event.preventDefault();
      changeQuery({ search: "" });
    }
    if (event.key === "ArrowDown" && onFocusRow) {
      event.preventDefault();
      onFocusRow();
    }
    if (event.key === "Enter" && onOpen && !event.repeat) {
      event.preventDefault();
      onOpen();
    }
  }

  return (
    <>
      <div className="text-muted-foreground text-xxs mb-2 flex flex-wrap items-center gap-x-2.5 gap-y-2 font-normal">
        <h2 id="catalog-title" className="font-display text-foreground text-xl">
          全部资料
        </h2>
        <span role="status">{count === total ? total : `${count} / ${total}`} 本教材</span>
        <Button
          type="button"
          variant="link"
          size="xs"
          shape="pill"
          className="text-muted-foreground aria-pressed:text-brand-accent aria-pressed:bg-accent-soft px-2 font-medium"
          aria-pressed={sort.key === "recent"}
          title="按最近打开的顺序排列"
          onClick={() => changeQuery({ sort: recentSort })}
        >
          最近学习优先
        </Button>
        <span
          id="catalog-tip"
          className="text-muted-foreground text-xxs md-plus:inline hidden font-normal"
        >
          单击选择，双击打开
        </span>
        <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-80 md:w-96">
          <Input
            ref={input}
            className="flex-1"
            type="search"
            aria-label="搜索书名或题库"
            aria-keyshortcuts="Control+F Meta+F"
            title="查找资料（Ctrl+F / ⌘F）"
            placeholder="搜索书名或题库…"
            value={search}
            onChange={(event) => changeQuery({ search: event.currentTarget.value })}
            onKeyDown={onSearchKey}
          />
          <Select
            aria-label="筛选掌握进度"
            title="全部答对且没有重答草稿时计为全部掌握"
            className="w-26"
            value={filter}
            onChange={(event) => {
              const value = event.currentTarget.value;
              if (value === "all" || value === "complete" || value === "incomplete") {
                changeQuery({ filter: value });
              }
            }}
          >
            <option value="all">全部进度</option>
            <option value="incomplete">仍需练习</option>
            <option value="complete">全部掌握</option>
          </Select>
        </div>
      </div>
      <div
        className={`${catalogColumns} border-control-border text-muted-foreground text-xxs min-h-8 border-b`}
      >
        <SortButton field="title" sort={sort} onSort={(next) => changeQuery({ sort: next })} />
        <SortButton field="progress" sort={sort} onSort={(next) => changeQuery({ sort: next })} />
        <span>阅读位置</span>
      </div>
    </>
  );
}

type ResultsProps = Pick<
  ListProps,
  "visible" | "selected" | "focusRow" | "registerRow" | "onSelect" | "onOpen"
>;

function CatalogResults({
  visible,
  selected,
  focusRow,
  registerRow,
  onSelect,
  onOpen,
}: ResultsProps) {
  function onRowKey(event: KeyboardEvent<HTMLButtonElement>, entry: CatalogEntry, index: number) {
    if (ignoreListKey(event)) {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (!event.repeat) {
        onOpen(entry);
      }
      return;
    }
    const next = nextRow(event.key, index, visible.length);
    const target = next === undefined ? undefined : visible[next];
    if (target) {
      event.preventDefault();
      focusRow(target.material.id);
    }
  }

  return (
    <div role="listbox" aria-label="学习资料列表" aria-describedby="catalog-tip">
      {visible.map((entry, index) => (
        <MaterialRow
          key={entry.material.id}
          entry={entry}
          register={registerRow}
          selected={entry === selected}
          onSelect={() => onSelect(entry.material.id)}
          onOpen={() => onOpen(entry)}
          onKeyDown={(event) => onRowKey(event, entry, index)}
        />
      ))}
    </div>
  );
}

type RowProps = {
  entry: CatalogEntry;
  selected: boolean;
  register: ListProps["registerRow"];
  onSelect: () => void;
  onOpen: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
};

function MaterialRow({ entry, register, selected, onSelect, onOpen, onKeyDown }: RowProps) {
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
      ref={(node) => register(id, node)}
      tabIndex={selected ? 0 : -1}
      onClick={(event) => event.currentTarget.focus()}
      onFocus={onSelect}
      onDoubleClick={onOpen}
      onKeyDown={onKeyDown}
      title={`${label} · 双击或按 Enter 打开`}
      className={`${catalogColumns} border-control-border/70 hover:bg-practice-surface aria-selected:bg-accent-soft dark:aria-selected:bg-brand-accent/15 focus-visible:outline-brand-accent aria-selected:before:bg-brand-accent relative min-h-14 w-full cursor-pointer rounded-xs border-b py-2 text-left select-none focus-visible:outline-2 focus-visible:-outline-offset-2 aria-selected:border-transparent aria-selected:before:absolute aria-selected:before:inset-y-3 aria-selected:before:left-0 aria-selected:before:w-0.75 aria-selected:before:rounded-xs`}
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
