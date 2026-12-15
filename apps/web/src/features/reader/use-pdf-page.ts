import type { PDFDocumentProxy, PdfLayout } from "@pageloop/reader/pdf";
import { useMemo, useSyncExternalStore } from "react";

type PdfResult<T> = T | "pending" | "failed";
export type PageView = PdfResult<PdfLayout>;

// 每个资源只属于本次打开的文件或页面。订阅时才启动加载，退出时使结果和清理任务一同失效。
function pdfResource<T>(load: ((signal: AbortSignal) => Promise<T>) | undefined) {
  let snapshot: PdfResult<T> = "pending";

  function subscribe(notify: () => void) {
    if (!load) {
      return () => {};
    }
    const controller = new AbortController();
    function publish(result: PdfResult<T>) {
      if (!controller.signal.aborted) {
        snapshot = result;
        notify();
      }
    }
    load(controller.signal).then(publish, () => publish("failed"));
    return () => {
      controller.abort();
      snapshot = "pending";
    };
  }

  return { subscribe, getSnapshot: () => snapshot };
}

async function openDocument(file: Blob, signal: AbortSignal) {
  const [{ openPdf }, data] = await Promise.all([
    import("@pageloop/reader/pdf"),
    file.arrayBuffer(),
  ]);
  signal.throwIfAborted();
  const task = openPdf(data);
  signal.addEventListener(
    "abort",
    () => {
      // 销毁失败交给宿主报告，避免旧文档的错误覆盖下一份文档。
      void task.destroy().catch((error: unknown) => reportError(error));
    },
    { once: true },
  );
  return task.promise;
}

async function loadPage(document: PDFDocumentProxy, number: number, signal: AbortSignal) {
  const [{ pdfPageLayout }, page] = await Promise.all([
    import("@pageloop/reader/pdf"),
    document.getPage(number),
  ]);
  signal.throwIfAborted();
  return pdfPageLayout(page);
}

export function usePdfPage(file: Blob | undefined, number: number): PageView | undefined {
  // 保持订阅目标稳定，同一本书翻页时复用文档和 worker，调整缩放时复用文字层。
  const source = useMemo(
    () => pdfResource(file ? (signal) => openDocument(file, signal) : undefined),
    [file],
  );
  const document = useSyncExternalStore(source.subscribe, source.getSnapshot);
  const page = useMemo(
    () =>
      pdfResource(
        typeof document === "object" ? (signal) => loadPage(document, number, signal) : undefined,
      ),
    [document, number],
  );
  const view = useSyncExternalStore(page.subscribe, page.getSnapshot);

  if (!file) {
    return undefined;
  }
  return document === "failed" ? "failed" : view;
}
