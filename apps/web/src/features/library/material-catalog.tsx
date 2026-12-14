import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { Input } from "@pageloop/ui/components/input";
import { Progress } from "@pageloop/ui/components/progress";
import { Select } from "@pageloop/ui/components/select";
import { type KeyboardEvent, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { ImportDialog } from "../import/import-dialog";
import { bookDescription } from "../import/prepare-import";
import { practiceSummary } from "../practice/practice-session";
import { type LibraryMaterial, useReaderStore } from "../reader/reader-store";
import { BookCover } from "./book-cover";
import { CurrentMaterial, QuickActions, readingPosition } from "./current-material";
import { materialLabels } from "./material-label";
import { practiceTarget } from "./practice-target";
import { recent as recentSort, type Sort, useCatalogView } from "./use-catalog-view";

const catalogColumns =
  "grid grid-cols-4 items-center gap-x-1.25 px-1.5 xs:grid-cols-5 sm:gap-x-2.5 sm:px-3 [&>:first-child]:col-span-2 xs:[&>:first-child]:col-span-3";

const names = new Intl.Collator("zh-CN", { numeric: true });

function normalize(text: string) {
  return text.normalize("NFKC").toLocaleLowerCase();
}

function catalogEntry(material: LibraryMaterial, label: string) {
  const { book, bookFileName, quiz } = material;
  const total = quiz?.questions.length ?? 0;
  const progress = practiceSummary(material.practice, total);
  return {
    material,
    label,
    progress,
    ratio: total ? progress.mastered / total : 0,
    text: normalize([label, book.title, book.author, bookFileName, quiz?.fileName].join("\n")),
  };
}

type CatalogEntry = ReturnType<typeof catalogEntry>;

function visibleEntries(entries: CatalogEntry[], search: string, filter: string, sort: Sort) {
  const words = normalize(search).trim().split(/\s+/).filter(Boolean);
  const visible = entries.filter(({ progress, text }) => {
    // 未添加题库的教材尚未完成练习，掌握比例按零处理。
    const matches = filter === "all" || progress.finished === (filter === "complete");
    return matches && words.every((word) => text.includes(word));
  });
  if (sort.key === "recent") {
    return visible;
  }
  return visible.sort((a, b) => {
    const byName = names.compare(a.material.materialName, b.material.materialName);
    return sort.key === "title"
      ? byName * sort.direction
      : (a.ratio - b.ratio) * sort.direction || byName;
  });
}

type SortButtonProps = {
  field: "title" | "progress";
  sort: Sort;
  onSort: (sort: Sort) => void;
};

function SortButton({ field, sort, onSort }: SortButtonProps) {
  const label = field === "title" ? "资料名称" : "掌握进度";
  const active = sort.key === field;
  const ascending = active ? sort.direction === -1 : field === "title";
  const direction = sort.direction === 1 ? "升序" : "降序";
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
      <span aria-hidden="true">{active ? (sort.direction === 1 ? "↑" : "↓") : "↕"}</span>
    </Button>
  );
}

function nextRow(key: string, index: number, count: number) {
  switch (key) {
    case "ArrowDown":
      return Math.min(index + 1, count - 1);
    case "ArrowUp":
      return Math.max(index - 1, 0);
    case "Home":
      return 0;
    case "End":
      return count - 1;
  }
}

function CatalogHeader({ compact }: { compact: CatalogEntry | undefined }) {
  return (
    <div className="md-plus:px-10 mx-auto flex w-full max-w-285 shrink-0 items-center justify-between gap-3 border-b border-transparent px-4 pt-5.5 pb-4">
      <h1 className={compact ? "sr-only" : "font-display text-3xl"}>资料库</h1>
      {compact ? (
        <QuickActions
          material={compact.material}
          label={compact.label}
          summary={compact.progress}
        />
      ) : null}
      <ImportDialog>
        <Button
          type="button"
          variant="secondary"
          className={compact ? "h-9 px-2 sm:px-3" : "h-9 px-3"}
        >
          <Icon name="plus" />
          <span className={compact ? "max-sm:sr-only" : undefined}>导入学习资料</span>
        </Button>
      </ImportDialog>
    </div>
  );
}

function NoResults({
  search,
  filter,
  clear,
}: {
  search: string;
  filter: string;
  clear: () => void;
}) {
  return (
    <div className="text-muted-foreground py-8 text-center text-sm wrap-anywhere">
      <p>
        {search
          ? "没有找到匹配的教材或题库"
          : filter === "complete"
            ? "还没有全部掌握的资料"
            : "没有仍需练习的资料"}
      </p>
      {search ? <p>搜索词「{search}」</p> : null}
      <Button type="button" variant="link" onClick={clear}>
        {filter === "all" ? "清空搜索" : "清除筛选"}
      </Button>
    </div>
  );
}

export default function MaterialCatalog({ materials }: { materials: LibraryMaterial[] }) {
  const {
    scroll,
    input,
    results,
    watchCard,
    compact,
    search,
    setSearch,
    filter,
    setFilter,
    sort,
    setSort,
  } = useCatalogView();
  const [choice, setChoice] = useState<number | null>(null);
  const navigate = useNavigate();
  const entries = useMemo(() => {
    const labelFor = materialLabels(materials);
    return materials.map((material) => catalogEntry(material, labelFor(material)));
  }, [materials]);
  const multiple = entries.length > 1;
  const visible = multiple ? visibleEntries(entries, search, filter, sort) : entries;
  const selected =
    visible.find(({ material }) => material.id === choice) ??
    visible.find(({ material }) => material === materials[0]) ??
    visible[0];

  function resume({ material, progress }: CatalogEntry) {
    const { openMaterial, jumpToQuestion } = useReaderStore.getState();
    openMaterial(material.id);
    const pending =
      progress.hasDraft || progress.mistakes ? practiceTarget(material, progress) : undefined;
    if (pending) {
      jumpToQuestion(pending.number);
    }
    void navigate("/reader", { state: pending ? { practiceFor: material.id } : null });
  }

  function onSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) {
      return;
    }
    if (event.key === "Escape" && search) {
      event.preventDefault();
      setSearch("");
    }
    if (event.key === "ArrowDown" && selected) {
      event.preventDefault();
      results.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus();
    }
    if (event.key === "Enter" && selected && !event.repeat) {
      event.preventDefault();
      resume(selected);
    }
  }

  function onRowKey(event: KeyboardEvent<HTMLButtonElement>, entry: CatalogEntry, index: number) {
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (!event.repeat) {
        resume(entry);
      }
      return;
    }
    const next = nextRow(event.key, index, visible.length);
    if (next !== undefined) {
      event.preventDefault();
      results.current?.querySelectorAll<HTMLButtonElement>('[role="option"]')[next]?.focus();
    }
  }

  return (
    <>
      <CatalogHeader compact={compact ? selected : undefined} />
      <div ref={scroll} className="min-h-0 flex-1 overflow-auto">
        <div className="md-plus:px-10 mx-auto w-full max-w-285 space-y-6.25 px-4 pb-8">
          {selected ? (
            <CurrentMaterial
              ref={watchCard}
              label={selected.label}
              key={selected.material.id}
              material={selected.material}
              summary={selected.progress}
              recent={selected === entries[0]}
              multiple={multiple}
            />
          ) : null}
          {multiple ? (
            <section aria-labelledby="catalog-title">
              <div className="text-muted-foreground text-xxs mb-2 flex flex-wrap items-center gap-x-2.5 gap-y-2 font-normal">
                <h2 id="catalog-title" className="font-display text-foreground text-xl">
                  全部资料
                </h2>
                <span role="status">
                  {visible.length === entries.length
                    ? entries.length
                    : `${visible.length} / ${entries.length}`}{" "}
                  本教材
                </span>
                <Button
                  type="button"
                  variant="link"
                  size="xs"
                  shape="pill"
                  className="text-muted-foreground aria-pressed:text-brand-accent aria-pressed:bg-accent-soft px-2 font-medium"
                  aria-pressed={sort.key === "recent"}
                  title="按最近打开的顺序排列"
                  onClick={() => setSort(recentSort)}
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
                    id="catalog-search"
                    ref={input}
                    className="flex-1"
                    type="search"
                    aria-label="搜索书名或题库"
                    aria-keyshortcuts="Control+F Meta+F"
                    title="查找资料（Ctrl+F / ⌘F）"
                    placeholder="搜索书名或题库…"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    onKeyDown={onSearchKey}
                  />
                  <Select
                    aria-label="筛选掌握进度"
                    title="全部答对且没有重答草稿时计为全部掌握"
                    className="w-26"
                    value={filter}
                    onChange={(event) => setFilter(event.currentTarget.value)}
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
                <SortButton field="title" sort={sort} onSort={setSort} />
                <SortButton field="progress" sort={sort} onSort={setSort} />
                <span>阅读位置</span>
              </div>
              {visible.length ? (
                <div
                  ref={results}
                  role="listbox"
                  aria-label="学习资料列表"
                  aria-describedby="catalog-tip"
                >
                  {visible.map((entry, index) => (
                    <MaterialRow
                      key={entry.material.id}
                      entry={entry}
                      recent={entry === entries[0]}
                      selected={entry === selected}
                      onSelect={() => setChoice(entry.material.id)}
                      onOpen={() => resume(entry)}
                      onKeyDown={(event) => onRowKey(event, entry, index)}
                    />
                  ))}
                </div>
              ) : (
                <NoResults
                  search={search.trim()}
                  filter={filter}
                  clear={() => {
                    setSearch("");
                    setFilter("all");
                    input.current?.focus();
                  }}
                />
              )}
            </section>
          ) : null}
        </div>
      </div>
    </>
  );
}

type RowProps = {
  entry: CatalogEntry;
  selected: boolean;
  recent: boolean;
  onSelect: () => void;
  onOpen: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
};

function MaterialRow({ entry, recent, selected, onSelect, onOpen, onKeyDown }: RowProps) {
  const { material, label, progress } = entry;
  const { id, book, quiz, selectedSectionIndex } = material;
  const info = quiz
    ? `${book.format ?? "TXT"} + ${quiz.questions.length} 题配套题库`
    : bookDescription(book);
  const description = book.author ? `${book.author} · ${info}` : info;

  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      data-recent={recent || undefined}
      tabIndex={selected ? 0 : -1}
      onClick={onSelect}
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
            {progress.mastered} / {quiz.questions.length} 题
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
          aria-valuetext={readingPosition(material)}
          value={selectedSectionIndex + 1}
          max={book.sections.length}
          showPercentage={false}
          className="max-sm:hidden"
        />
        {readingPosition(material)}
      </span>
    </button>
  );
}
