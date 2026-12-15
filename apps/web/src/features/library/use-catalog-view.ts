import { useCallback, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router";
import { observeVisibility } from "../../hooks/observe-visibility";
import { useListFocus } from "../../hooks/use-list-focus";
import type { AppShellContext } from "../../layouts/app-shell";
import { useReaderStore } from "../reader/reader-store";
import {
  type CatalogEntry,
  type CatalogQuery,
  recentSort,
  visibleEntries,
} from "./catalog-entries";
import type { LibraryControls } from "./library-page";

export type CatalogSnapshot = {
  nextMaterialId: number;
  query: CatalogQuery;
  top: number;
};

function useCatalogPosition(
  selectedId: number | undefined,
  query: CatalogQuery,
  nextMaterialId: number,
  saved: (CatalogSnapshot & { recentId: number | undefined }) | null,
  { search, importButton }: LibraryControls,
) {
  const { saveCatalog } = useOutletContext<AppShellContext>();
  const scroll = useRef<HTMLDivElement>(null);
  const openLink = useRef<HTMLAnchorElement>(null);
  const { focus, register } = useListFocus<number>();

  const previousSelection = useRef(selectedId);
  useLayoutEffect(() => {
    const previous = previousSelection.current;
    previousSelection.current = selectedId;
    if (previous === selectedId) {
      return;
    }
    if (previous === undefined) {
      // 从空结果恢复时，资料卡重新插入列表上方，让筛选控件和第一条结果一起露出。
      search.current?.scrollIntoView({ block: "center" });
    } else if (document.activeElement === document.body) {
      // 直接更新题库使原资料卡退出搜索结果时，不打断已经移到其他控件的焦点。
      search.current?.focus();
    }
  }, [selectedId, search]);

  useLayoutEffect(() => {
    if (!saved || !scroll.current) {
      return;
    }
    scroll.current.scrollTop = saved.top;
    // 完成练习后教材可能不再匹配筛选。单本教材没有搜索框，直接回到阅读入口。
    const row =
      saved.recentId === undefined ? undefined : focus(saved.recentId, { preventScroll: true });
    const target = row ?? search.current ?? openLink.current;
    if (!row) {
      target?.focus({ preventScroll: true });
    }
    target?.scrollIntoView({ block: "nearest" });
  }, [saved, focus, search]);

  // 只在离开资料库时保存当时的查询条件和滚动位置，输入期间不写入外层布局。
  const remember = useEffectEvent((top: number) => {
    saveCatalog({ nextMaterialId, query, top });
  });
  useLayoutEffect(() => {
    const container = scroll.current;
    return () => remember(container?.scrollTop ?? 0);
  }, []);

  function focusAfterRemoval() {
    (openLink.current ?? search.current ?? importButton.current)?.focus();
  }

  return {
    scroll,
    input: search,
    openLink,
    focusAfterRemoval,
    focusRow: focus,
    registerRow: register,
  };
}

function useCompactHeader() {
  const [compact, setCompact] = useState(false);
  // 回调 ref 保持稳定，更新查询条件时只在预览卡片更换后重新订阅。
  const watchCard = useCallback(
    (card: HTMLElement) => observeVisibility(card, (visible) => setCompact(!visible)),
    [],
  );
  return { compact, watchCard };
}

export function useCatalogView(entries: CatalogEntry[], controls: LibraryControls) {
  const { catalog } = useOutletContext<AppShellContext>();
  // 移除后再导入，教材总数可能不变。用进入资料库时的编号判断是否有新导入。
  const [nextMaterialId] = useState(() => useReaderStore.getState().nextMaterialId);
  const [saved] = useState(() =>
    catalog?.nextMaterialId === nextMaterialId
      ? { ...catalog, recentId: entries[0]?.material.id }
      : null,
  );
  const [query, setQuery] = useState<CatalogQuery>(
    saved?.query ?? { search: "", filter: "all", sort: recentSort },
  );
  const [choice, setChoice] = useState<number | null>(null);
  const visible = visibleEntries(entries, query);
  const selected =
    visible.find(({ material }) => material.id === choice) ??
    visible.find((entry) => entry === entries[0]) ??
    visible[0];
  const { scroll, openLink, focusAfterRemoval, ...rowControls } = useCatalogPosition(
    selected?.material.id,
    query,
    nextMaterialId,
    saved,
    controls,
  );
  const header = useCompactHeader();

  function changeQuery(patch: Partial<CatalogQuery>) {
    setQuery((previous) => ({ ...previous, ...patch }));
  }

  return {
    scroll,
    openLink,
    focusAfterRemoval,
    ...header,
    selected,
    list: { ...rowControls, query, changeQuery, visible, onSelect: setChoice },
  };
}
