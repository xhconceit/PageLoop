import { Button } from "@pageloop/ui/components/button";
import { Input } from "@pageloop/ui/components/input";
import { Select } from "@pageloop/ui/components/select";
import type { KeyboardEvent, Ref } from "react";
import type { CatalogQuery, CatalogSort } from "../../../shared/materials/catalog-view";
import { recentSort } from "./catalog-entries";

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

type ControlsProps = {
  input: Ref<HTMLInputElement>;
  query: CatalogQuery;
  changeQuery: (patch: Partial<CatalogQuery>) => void;
  count: number;
  total: number;
  columns: string;
  onSearchKey: (event: KeyboardEvent<HTMLInputElement>) => void;
};

export function CatalogControls({
  input,
  query,
  changeQuery,
  count,
  total,
  columns,
  onSearchKey,
}: ControlsProps) {
  const { search, filter, sort } = query;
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
        className={`${columns} border-control-border text-muted-foreground text-xxs min-h-8 border-b`}
      >
        <SortButton field="title" sort={sort} onSort={(next) => changeQuery({ sort: next })} />
        <SortButton field="progress" sort={sort} onSort={(next) => changeQuery({ sort: next })} />
        <span>阅读位置</span>
      </div>
    </>
  );
}
