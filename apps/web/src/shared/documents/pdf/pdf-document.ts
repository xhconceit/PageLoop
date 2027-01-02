import type { PDFDocumentProxy } from "@pageloop/reader/pdf";
import { type PdfArea, pageUnits } from "../../../data/state/pdf-area";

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

// 阅读区、可见的图片摘录和识别任务共用同一个原件。最后一个使用者离开时销毁 worker。
const documents = new WeakMap<
  Blob,
  {
    loaded: Promise<PDFDocumentProxy>;
    lifetime: AbortController;
    readers: number;
  }
>();

function createSource(file: Blob) {
  const lifetime = new AbortController();
  const source = { lifetime, loaded: openDocument(file, lifetime.signal), readers: 0 };
  documents.set(file, source);
  return source;
}

export function acquirePdf(file: Blob, signal: AbortSignal) {
  signal.throwIfAborted();
  const source = documents.get(file) ?? createSource(file);
  source.readers++;
  signal.addEventListener(
    "abort",
    () => {
      source.readers--;
      if (!source.readers) {
        documents.delete(file);
        source.lifetime.abort();
      }
    },
    { once: true },
  );
  return source.loaded;
}

export type Clip = { file: Blob; pageNumber: number; area: PdfArea };

const maxEdge = { preview: 800, neighbor: 1600, ocr: 4096 };

export async function renderClip(
  { file, pageNumber, area }: Clip,
  purpose: keyof typeof maxEdge,
  signal: AbortSignal,
) {
  const pdf = await acquirePdf(file, signal);
  signal.throwIfAborted();
  const page = await pdf.getPage(pageNumber);
  signal.throwIfAborted();
  const full = page.getViewport({ scale: 1 });
  const width = (full.width * (area.right - area.left)) / pageUnits;
  const height = (full.height * (area.bottom - area.top)) / pageUnits;
  const limit = maxEdge[purpose];
  const scale = Math.min(purpose === "preview" ? 2 : 3, limit / Math.max(width, height));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const x = (viewport.width * area.left) / pageUnits;
  const y = (viewport.height * area.top) / pageUnits;
  // 直接裁出原始图像，避开阅读区的高亮、页边标记和当前缩放造成的精度损失。
  const render = page.render({ canvas, viewport, transform: [1, 0, 0, 1, -x, -y] });
  const cancel = () => render.cancel();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    await render.promise;
    return canvas;
  } finally {
    signal.removeEventListener("abort", cancel);
    page.cleanup();
  }
}
