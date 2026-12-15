import { useCallback, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router";
import type { AppShellContext } from "../../layouts/app-shell";
import { useReaderStore } from "../reader/reader-store";
import {
  type CatalogEntry,
  type CatalogQuery,
  recentSort,
  visibleEntries,
} from "./catalog-entries";

export type CatalogSnapshot = {
  nextMaterialId: number;
  query: CatalogQuery;
  top: number;
};

function useCatalogPosition(
  hasResults: boolean,
  query: CatalogQuery,
  nextMaterialId: number,
  saved: CatalogSnapshot | null,
) {
  const { saveCatalog } = useOutletContext<AppShellContext>();
  const scroll = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);

  // 从空结果恢复时，资料卡会重新插入列表上方，让筛选控件和第一条结果一起露出。
  const wasEmpty = useRef(false);
  useLayoutEffect(() => {
    if (wasEmpty.current && hasResults) {
      input.current?.scrollIntoView({ block: "center" });
    }
    wasEmpty.current = !hasResults;
  }, [hasResults]);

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

  // 只在离开资料库时保存当时的查询条件和滚动位置，输入期间不写入外层布局。
  const remember = useEffectEvent((top: number) => {
    saveCatalog({ nextMaterialId, query, top });
  });
  useLayoutEffect(() => {
    const container = scroll.current;
    return () => remember(container?.scrollTop ?? 0);
  }, []);

  return { scroll, input, results };
}

export function useCatalogView(entries: CatalogEntry[]) {
  const { catalog } = useOutletContext<AppShellContext>();
  // 移除后再导入，教材总数可能不变。用进入资料库时的编号判断是否有新导入。
  const [nextMaterialId] = useState(() => useReaderStore.getState().nextMaterialId);
  const [saved] = useState(() => (catalog?.nextMaterialId === nextMaterialId ? catalog : null));
  const [query, setQuery] = useState<CatalogQuery>(
    saved?.query ?? { search: "", filter: "all", sort: recentSort },
  );
  const [choice, setChoice] = useState<number | null>(null);
  const visible = visibleEntries(entries, query);
  const selected =
    visible.find(({ material }) => material.id === choice) ??
    visible.find((entry) => entry === entries[0]) ??
    visible[0];
  const position = useCatalogPosition(visible.length > 0, query, nextMaterialId, saved);
  const [compact, setCompact] = useState(false);
  // 回调 ref 保持稳定，更新查询条件时只在预览卡片更换后重新订阅。
  const watchCard = useCallback((card: HTMLElement) => {
    let active = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (active && entry) {
        setCompact(!entry.isIntersecting);
      }
    });
    observer.observe(card);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, []);

  function changeQuery(patch: Partial<CatalogQuery>) {
    setQuery((previous) => ({ ...previous, ...patch }));
  }

  return { ...position, watchCard, compact, query, changeQuery, selected, visible, setChoice };
}
