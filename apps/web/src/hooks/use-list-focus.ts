import { useCallback, useRef } from "react";

export function nextRow(key: string, index: number, count: number) {
  if (count === 0) {
    return;
  }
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

// 键盘按当前顺序移动，节点按条目标识登记。排序或筛选不会改变标识的含义。
export function useListFocus<Id extends string | number>() {
  const rows = useRef(new Map<Id, HTMLButtonElement>());
  const register = useCallback((id: Id, node: HTMLButtonElement | null) => {
    if (!node) {
      return;
    }
    const list = rows.current;
    list.set(id, node);
    return () => {
      list.delete(id);
    };
  }, []);
  const focus = useCallback((id: Id, options?: FocusOptions) => {
    const target = rows.current.get(id);
    target?.focus(options);
    return target;
  }, []);
  return { register, focus };
}
