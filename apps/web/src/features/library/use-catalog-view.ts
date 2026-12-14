import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router";
import type { AppShellContext } from "../../layouts/app-shell";
import { useReaderStore } from "../reader/reader-store";

export type Sort = { key: "recent" | "title" | "progress"; direction: 1 | -1 };
export const recent: Sort = { key: "recent", direction: 1 };

export type CatalogSnapshot = {
  nextMaterialId: number;
  search: string;
  filter: string;
  sort: Sort;
  top: number;
};

export function useCatalogView() {
  const { catalog } = useOutletContext<AppShellContext>();
  // 移除后再导入，教材总数可能不变。用进入资料库时的编号判断是否有新导入。
  const [nextMaterialId] = useState(() => useReaderStore.getState().nextMaterialId);
  const [saved] = useState(() =>
    catalog.current?.nextMaterialId === nextMaterialId ? catalog.current : null,
  );
  const [search, setSearch] = useState(saved?.search ?? "");
  const [filter, setFilter] = useState(saved?.filter ?? "all");
  const [sort, setSort] = useState(saved?.sort ?? recent);
  const scroll = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  const watchCard = useCallback((card: HTMLElement) => {
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) {
        setCompact(!entry.isIntersecting);
      }
    });
    observer.observe(card);
    return () => observer.disconnect();
  }, []);

  // 从空结果恢复时，资料卡会重新插入列表上方，让筛选控件和第一条结果一起露出。
  const wasEmpty = useRef(false);
  useLayoutEffect(() => {
    if (wasEmpty.current && results.current) {
      input.current?.scrollIntoView({ block: "center" });
    }
    wasEmpty.current = !results.current;
  });

  useLayoutEffect(() => {
    if (saved && scroll.current) {
      scroll.current.scrollTop = saved.top;
      // 完成练习后，刚打开的教材可能不再符合当前筛选条件。
      const row = results.current?.querySelector<HTMLButtonElement>(
        '[aria-selected="true"][data-recent]',
      );
      const target = row ?? input.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "nearest" });
    }
  }, [saved]);

  useLayoutEffect(() => {
    const container = scroll.current;
    return () => {
      catalog.current = {
        nextMaterialId,
        search,
        filter,
        sort,
        top: container?.scrollTop ?? 0,
      };
    };
  }, [catalog, nextMaterialId, search, filter, sort]);

  return {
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
  };
}
