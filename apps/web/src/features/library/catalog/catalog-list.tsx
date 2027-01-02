import { Button } from "@pageloop/ui/components/button";
import type { KeyboardEvent } from "react";
import { nextRow } from "../../../hooks/use-list-focus";
import type { CatalogQuery } from "../../../shared/materials/catalog-view";
import { CatalogControls } from "./catalog-controls";
import type { CatalogEntry } from "./catalog-entries";
import { MaterialRow } from "./material-row";
import type { useCatalogView } from "./use-catalog-view";

const catalogColumns =
  "grid grid-cols-4 items-center gap-x-1.25 px-1.5 xs:grid-cols-5 sm:gap-x-2.5 sm:px-3 [&>:first-child]:col-span-2 xs:[&>:first-child]:col-span-3";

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
  function onSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (ignoreListKey(event)) {
      return;
    }
    if (event.key === "Escape" && query.search) {
      event.preventDefault();
      changeQuery({ search: "" });
    }
    if (event.key === "ArrowDown" && selected) {
      event.preventDefault();
      focusRow(selected.material.id);
    }
    if (event.key === "Enter" && selected && !event.repeat) {
      event.preventDefault();
      onOpen(selected);
    }
  }

  return (
    <section aria-labelledby="catalog-title">
      <CatalogControls
        input={input}
        query={query}
        changeQuery={changeQuery}
        count={visible.length}
        total={total}
        columns={catalogColumns}
        onSearchKey={onSearchKey}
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
          ref={(node) => registerRow(entry.material.id, node)}
          columns={catalogColumns}
          selected={entry === selected}
          onSelect={() => onSelect(entry.material.id)}
          onOpen={() => onOpen(entry)}
          onKeyDown={(event) => onRowKey(event, entry, index)}
        />
      ))}
    </div>
  );
}
