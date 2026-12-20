import {
  GlobalWorkerOptions,
  getDocument,
  type PDFDocumentProxy,
  type PDFPageProxy,
  Util,
} from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { numberedHeading } from "./headings";
import type { Textbook } from "./textbook";

// 本地解析，按需读取东亚字符映射、标准字体和图像解码器。Vite 为生产文件添加哈希。
const assets = import.meta.glob<string>(
  [
    "../node_modules/pdfjs-dist/cmaps/*.bcmap",
    "../node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}",
    "../node_modules/pdfjs-dist/wasm/*.wasm",
  ],
  { eager: true, query: "?url&no-inline", import: "default" },
);
const files = new Map(Object.entries(assets).map(([path, url]) => [path.split("/").at(-1), url]));

class PdfAssets {
  async fetch({ filename }: { filename: string }) {
    const url = files.get(filename);
    if (!url) {
      throw new Error("未找到 PDF 字体或解码资源。");
    }
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error("无法加载 PDF 字体或解码资源。");
    }
    return new Uint8Array(await response.arrayBuffer());
  }
}

export function openPdf(bytes: ArrayBuffer) {
  GlobalWorkerOptions.workerSrc = worker;
  return getDocument({ data: bytes, useWorkerFetch: false, BinaryDataFactory: PdfAssets });
}

type Content = Awaited<ReturnType<PDFPageProxy["getTextContent"]>>;

// 每个 PDF 文本块的换行也占一个字符，导入和原页选区必须使用同一套偏移。
function pageText(content: Content) {
  let body = "";
  for (const item of content.items) {
    if ("str" in item) {
      body += item.str + (item.hasEOL ? "\n" : "");
    }
  }
  return body;
}

async function textLayer(page: PDFPageProxy) {
  try {
    return await page.getTextContent();
  } catch (cause) {
    if (
      cause instanceof Error &&
      ["PasswordException", "InvalidPDFException", "AbortException"].includes(cause.name)
    ) {
      throw cause;
    }
    return null;
  }
}

async function readPage(pdf: PDFDocumentProxy, number: number, signal?: AbortSignal) {
  const page = await pdf.getPage(number);
  let body = "";
  try {
    const content = await textLayer(page);
    if (content) {
      body = pageText(content);
    } else {
      // 仅在文字提取报错时检查原页绘制指令，正常的扫描页无需在导入时解码图片。
      signal?.throwIfAborted();
      await page.getOperatorList();
    }
  } finally {
    page.cleanup();
  }
  const label = `第 ${number} 页`;
  const headings = body
    .split("\n")
    .map((line) => line.trim())
    .filter(numberedHeading);
  return {
    title: headings[0] ?? label,
    body,
    startLine: number,
    aliases: [label, ...headings.slice(1)],
  };
}

function field(info: object, key: string) {
  const value = Reflect.get(info, key);
  return typeof value === "string" ? value.trim() : "";
}

export async function parsePdf(
  bytes: ArrayBuffer,
  fallbackTitle: string,
  signal?: AbortSignal,
): Promise<Textbook> {
  signal?.throwIfAborted();
  const task = openPdf(bytes);
  const sections: Textbook["sections"] = [];
  let title = fallbackTitle;
  let author = "";
  try {
    const pdf = await task.promise;
    const metadata = await pdf.getMetadata().catch(() => null);
    if (metadata) {
      title = field(metadata.info, "Title") || title;
      author = field(metadata.info, "Author");
    }
    for (let number = 1; number <= pdf.numPages; number++) {
      signal?.throwIfAborted();
      // biome-ignore lint/performance/noAwaitInLoops: 逐页释放资源，避免同时解码整本教材的字体、图像和正文。
      sections.push(await readPage(pdf, number, signal));
    }
  } catch (cause) {
    signal?.throwIfAborted();
    if (cause instanceof Error && cause.name === "PasswordException") {
      throw new Error("PDF 需要密码，请先解锁文件再导入。");
    }
    throw new Error("无法读取这份 PDF，请确认文件格式正确且没有损坏。");
  } finally {
    await task.destroy();
  }
  signal?.throwIfAborted();
  if (!sections.length) {
    throw new Error("PDF 中没有页面，请选择包含页面的文件。");
  }
  return { title, ...(author ? { author } : {}), sections };
}

export async function pdfPageLayout(page: PDFPageProxy) {
  const viewport = page.getViewport({ scale: 1 });
  const content = await textLayer(page);
  const sheet = { page, width: viewport.width, height: viewport.height };
  if (!content?.items.length) {
    return { ...sheet, runs: [] };
  }
  const context = document.createElement("canvas").getContext("2d");
  if (!context) {
    throw new Error("当前环境不支持绘制 PDF。");
  }
  let offset = 0;
  const runs = [];
  for (const item of content.items.filter((part) => "str" in part)) {
    const start = offset;
    const end = start + item.str.length;
    offset = end + Number(item.hasEOL);
    if (!item.str) {
      continue;
    }
    const style = content.styles[item.fontName];
    const transform = Util.transform(viewport.transform, item.transform);
    const fontSize = Math.hypot(transform[2], transform[3]);
    const angle = Math.atan2(transform[1], transform[0]) + (style?.vertical ? Math.PI / 2 : 0);
    const fontFamily = style?.fontFamily || "sans-serif";
    context.font = `${fontSize}px ${fontFamily}`;
    const width = (style?.vertical ? item.height : item.width) * viewport.scale * viewport.userUnit;
    const {
      width: measured,
      fontBoundingBoxAscent: up,
      fontBoundingBoxDescent: down,
    } = context.measureText(item.str);
    // 选区绘制使用浏览器替代字体，应以该字体的基线为准。
    const ascent = fontSize * (up / (up + down) || style?.ascent || 0.8);
    const stretch = measured && width ? width / measured : 1;
    runs.push({
      start,
      end,
      right: transform[4] + Math.cos(angle) * width,
      dir: item.dir,
      style: {
        left: transform[4] + Math.sin(angle) * ascent,
        top: transform[5] - Math.cos(angle) * ascent,
        fontSize,
        fontFamily,
        transform: `rotate(${angle}rad) scaleX(${stretch})`,
      },
    });
  }
  return { ...sheet, runs };
}

export type PdfLayout = Awaited<ReturnType<typeof pdfPageLayout>>;
export type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";
