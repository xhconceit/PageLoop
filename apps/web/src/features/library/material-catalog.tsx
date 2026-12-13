import { Button } from "@pageloop/ui/components/button";
import { Input } from "@pageloop/ui/components/input";
import { Progress } from "@pageloop/ui/components/progress";
import { Select } from "@pageloop/ui/components/select";
import { type KeyboardEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { bookDescription } from "../import/prepare-import";
import { practiceSummary } from "../practice/practice-session";
import { type LibraryMaterial, useReaderStore } from "../reader/reader-store";
import { BookCover } from "./book-cover";
import { CurrentMaterial } from "./current-material";
import { practiceTarget } from "./practice-target";

type Sort = { key: "recent" | "title" | "progress"; direction: 1 | -1 };
const recent: Sort = { key: "recent", direction: 1 };
const names = new Intl.Collator("zh-CN", { numeric: true });

function normalize(text: string) {
  return text.normalize("NFKC").toLocaleLowerCase();
}

function catalogEntry(material: LibraryMaterial) {
  const { materialName, book, bookFileName, quiz } = material;
  const total = quiz?.questions.length ?? 0;
  const progress = practiceSummary(material.practice, total);
  return {
    material,
    progress,
    ratio: total ? progress.mastered / total : 0,
    text: normalize(
      [materialName, book.title, book.author, bookFileName, quiz?.fileName].join("\n"),
    ),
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
  const label = field === "title" ? "资料名称" : "练习进度";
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

function useCatalogFocus() {
  const input = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const returning = useLocation().state?.fromReader;
  useLayoutEffect(() => {
    if (returning) {
      results.current
        ?.querySelector<HTMLButtonElement>('[aria-selected="true"]')
        ?.focus({ preventScroll: true });
    }
  }, [returning]);

  return { input, results };
}

export function MaterialCatalog({ materials }: { materials: LibraryMaterial[] }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState(recent);
  const [choice, setChoice] = useState<number | null>(null);
  const { input, results } = useCatalogFocus();
  const navigate = useNavigate();
  const entries = useMemo(() => materials.map(catalogEntry), [materials]);
  const visible = visibleEntries(entries, search, filter, sort);
  const selected =
    visible.find(({ material }) => material.id === choice) ??
    visible.find(({ material }) => material === materials[0]) ??
    visible[0];
  const featured = selected ?? entries[0];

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
      {featured ? (
        <CurrentMaterial
          key={featured.material.id}
          material={featured.material}
          summary={featured.progress}
          recent={featured === entries[0]}
        />
      ) : null}
      <section aria-labelledby="catalog-title">
        <div className="text-muted-foreground text-xxs mb-2 flex flex-wrap items-center gap-x-2.5 gap-y-2 font-normal">
          <h2 id="catalog-title" className="font-display text-section text-foreground">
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
            onClick={() => setSort(recent)}
          >
            最近学习优先
          </Button>
          <span
            id="catalog-tip"
            className="text-muted-foreground text-xxs desktop:inline hidden font-normal"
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
              aria-label="筛选练习进度"
              className="w-26"
              value={filter}
              onChange={(event) => setFilter(event.currentTarget.value)}
            >
              <option value="all">全部进度</option>
              <option value="incomplete">未完成</option>
              <option value="complete">已完成</option>
            </Select>
          </div>
        </div>
        <div className="catalog-columns border-control-border text-muted-foreground text-xxs min-h-8 border-b">
          <SortButton field="title" sort={sort} onSort={setSort} />
          <SortButton field="progress" sort={sort} onSort={setSort} />
          <span>阅读进度</span>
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
                selected={entry === selected}
                onSelect={() => setChoice(entry.material.id)}
                onOpen={() => resume(entry)}
                onKeyDown={(event) => onRowKey(event, entry, index)}
              />
            ))}
          </div>
        ) : (
          <div className="text-muted-foreground py-8 text-center text-sm wrap-anywhere">
            <p>
              {search.trim()
                ? "没有找到匹配的教材或题库"
                : filter === "complete"
                  ? "还没有已完成的资料"
                  : "没有未完成的资料"}
            </p>
            {search.trim() ? <p>搜索词「{search.trim()}」</p> : null}
            <Button
              type="button"
              variant="link"
              onClick={() => {
                setSearch("");
                setFilter("all");
                input.current?.focus();
              }}
            >
              {filter === "all" ? "清空搜索" : "清除筛选"}
            </Button>
          </div>
        )}
      </section>
    </>
  );
}

type RowProps = {
  entry: CatalogEntry;
  selected: boolean;
  onSelect: () => void;
  onOpen: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
};

function MaterialRow({ entry, selected, onSelect, onOpen, onKeyDown }: RowProps) {
  const { material, progress } = entry;
  const { id, materialName, book, quiz, selectedSectionIndex } = material;
  const info = quiz
    ? `${book.format ?? "TXT"} + ${quiz.questions.length} 题配套题库`
    : bookDescription(book);
  const description = book.author ? `${book.author} · ${info}` : info;

  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      tabIndex={selected ? 0 : -1}
      onClick={onSelect}
      onFocus={onSelect}
      onDoubleClick={onOpen}
      onKeyDown={onKeyDown}
      title={`${materialName} · 双击或按 Enter 打开`}
      className="catalog-columns border-control-border/70 hover:bg-practice-surface aria-selected:bg-accent-soft dark:aria-selected:bg-brand-accent/15 focus-visible:outline-brand-accent aria-selected:before:bg-brand-accent relative min-h-14 w-full cursor-pointer rounded-xs border-b py-2 text-left select-none focus-visible:outline-2 focus-visible:-outline-offset-2 aria-selected:border-transparent aria-selected:before:absolute aria-selected:before:inset-y-3 aria-selected:before:left-0 aria-selected:before:w-0.75 aria-selected:before:rounded-xs"
    >
      <span className="flex min-w-0 items-center gap-1.5 sm:gap-3">
        <BookCover id={id} title={materialName} miniature />
        <span className="grid min-w-0 gap-px">
          <strong className="truncate text-sm leading-snug font-semibold" title={materialName}>
            {materialName}
          </strong>
          <span className="text-muted-foreground text-xxs truncate font-normal" title={description}>
            {description}
          </span>
        </span>
      </span>
      <span className="text-muted-foreground text-xs font-normal tabular-nums">
        {quiz ? (
          <>
            <span className="sr-only sm:not-sr-only">已作答 </span>
            {progress.completed} / {quiz.questions.length} 题
            <span className="text-xxs block font-normal">已掌握 {progress.mastered}</span>
          </>
        ) : (
          "未添加"
        )}
      </span>
      <Progress
        size="sm"
        aria-label={`${materialName}阅读进度`}
        value={selectedSectionIndex + 1}
        max={book.sections.length}
      />
    </button>
  );
}
