import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { fullPage } from "../../../data/state/pdf-area";
import { renderClip } from "../../../shared/documents/pdf/pdf-document";

function createPreviews(file: Blob, canvases: Map<number, HTMLCanvasElement>) {
  const tasks = new Map<number, AbortController>();
  let previous: number | undefined;
  let direction = 1;
  let ahead: number[] = [];

  function continueAhead() {
    if (tasks.size === 0) {
      const page = ahead.shift();
      if (page !== undefined) {
        void preload(page);
      }
    }
  }

  async function preload(page: number) {
    const task = new AbortController();
    tasks.set(page, task);
    try {
      const clip = { file, pageNumber: page + 1, area: fullPage };
      const canvas = await renderClip(clip, "neighbor", task.signal);
      if (!task.signal.aborted) {
        canvases.set(page, canvas);
      }
    } catch {
      // 预览不可用时由阅读区照常加载目标页并报告错误。
    } finally {
      if (tasks.get(page) === task) {
        tasks.delete(page);
        continueAhead();
        task.abort();
      }
    }
  }

  function schedule(next: number[]) {
    // 翻页后仍有用的在途预览可以继续，连同两侧新任务合计最多并行两页。
    const first = ahead[0];
    if (first !== undefined && (!next.length || (next.length === 1 && tasks.has(first)))) {
      next.push(first);
      ahead.shift();
    }
    for (const [page, task] of tasks) {
      if (!next.includes(page)) {
        task.abort();
        tasks.delete(page);
      }
    }
    for (const page of next) {
      if (!tasks.has(page)) {
        void preload(page);
      }
    }
  }

  function update(index: number, total: number) {
    if (previous !== undefined && previous !== index) {
      direction = Math.sign(index - previous);
    }
    previous = index;
    const adjacent = [index + direction, index - direction];
    const farther = [index + 2 * direction, index + 3 * direction];
    // 正在显示的预览也保留一份引用。回翻时直接复用，画布的挂载和移除由阅读区处理。
    const keep = new Set(
      [index, ...adjacent, ...farther].filter((page) => page >= 0 && page < total),
    );
    for (const page of canvases.keys()) {
      if (!keep.has(page)) {
        canvases.delete(page);
      }
    }

    // 紧邻两页优先并行，之后沿阅读方向逐页预绘。翻页时复用仍排在最前的在途任务。
    const missing = (page: number) => keep.has(page) && !canvases.has(page);
    ahead = farther.filter(missing);
    schedule(adjacent.filter(missing));
  }

  function clear() {
    for (const task of tasks.values()) {
      task.abort();
    }
    tasks.clear();
    canvases.clear();
  }
  return { update, clear };
}

export function usePdfNeighbors(
  file: Blob | undefined,
  index: number,
  total: number,
): RefObject<ReadonlyMap<number, HTMLCanvasElement>> {
  const previews = useRef(new Map<number, HTMLCanvasElement>());
  const book = useRef<ReturnType<typeof createPreviews> | null>(null);

  useLayoutEffect(() => {
    if (!file) {
      return;
    }
    const cache = createPreviews(file, previews.current);
    book.current = cache;
    return () => {
      cache.clear();
      book.current = null;
    };
  }, [file]);

  useEffect(() => {
    if (file) {
      book.current?.update(index, total);
    }
  }, [file, index, total]);

  return previews;
}
