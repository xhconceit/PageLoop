import type { BookImage, Textbook } from "./textbook";

export type { BookImage, Textbook } from "./textbook";

export const bookExtensions = [".pdf", ".docx", ".epub", ".txt"] as const;

// 同一阅读区的插图共用压缩包，切换小节后不再持有解压上下文。
export function illustrationLoader(file: Blob) {
  async function open() {
    const { openImages } = await import("./illustrations");
    return openImages(await file.arrayBuffer());
  }
  let archive: ReturnType<typeof open> | undefined;
  return async (image: BookImage, signal: AbortSignal) => {
    signal.throwIfAborted();
    if (typeof image.source !== "string") {
      return image.source;
    }
    archive ??= open();
    const read = await archive;
    return read(image.source, signal);
  };
}

type BookExtension = (typeof bookExtensions)[number];
const parserVersion = 1;

function bookExtension(name: string) {
  const extension = bookExtensions.find((suffix) => name.toLowerCase().endsWith(suffix));
  if (!extension) {
    throw new Error("请选择 PDF、DOCX、EPUB 或 TXT 教材。");
  }
  return extension;
}

// 先保留原文标题是否缺失的信息。两个文件可能内容相同，文件名不同。
function withTitle(book: Textbook, name: string, extension: BookExtension): Textbook {
  return book.title
    ? book
    : { ...book, title: name.slice(0, -extension.length).trim() || "未命名教材" };
}

export async function parseBookFile(
  file: File,
  signal?: AbortSignal,
  options?: { purpose: "backup" },
): Promise<Textbook> {
  const extension = bookExtension(file.name);
  const book = await parseContent(file, extension, signal, options);
  return withTitle(book, file.name, extension);
}

// 仅在同一次资料库加载中复用已核验的原件。导入和备份试读仍独立解析每份文件。
export function createBookParser() {
  const parsed = new Map<string, Promise<Textbook>>();
  return async (fileName: string, digest: string, bytes: Uint8Array<ArrayBuffer>) => {
    const extension = bookExtension(fileName);
    const key = `${parserVersion}:${extension}:${digest}`;
    let content = parsed.get(key);
    if (!content) {
      content = parseContent(new File([bytes], fileName), extension);
      parsed.set(key, content);
    }
    return withTitle(await content, fileName, extension);
  };
}

// 格式解析器按需加载，打开资料库和阅读纯文本都不需要加载 PDF 或压缩包代码。
async function parseContent(
  file: File,
  extension: BookExtension,
  signal?: AbortSignal,
  options?: { purpose: "backup" },
): Promise<Textbook> {
  if (!file.size) {
    throw new Error("教材文件为空，请选择包含正文的文件。");
  }
  const bytes = await file.arrayBuffer().catch(() => {
    throw new Error("无法读取教材，请重新选择文件。");
  });
  signal?.throwIfAborted();
  // 选中的文件可能在导入后被移动，PDF 解析器也会接管字节。先保留副本供保存和原页阅读复用。
  const originalFile = new Blob([bytes], {
    type: extension === ".pdf" ? "application/pdf" : file.type,
  });
  switch (extension) {
    case ".pdf": {
      const { parsePdf } = await import("./pdf");
      const book = await parsePdf(bytes, "", signal);
      return { ...book, format: "PDF", originalFile };
    }
    case ".docx": {
      const { parseDocx } = await import("./docx");
      const book = await parseDocx(bytes, "", { ...options, signal });
      return { ...book, format: "DOCX", originalFile };
    }
    case ".epub": {
      const { parseEpub } = await import("./epub");
      const book = await parseEpub(bytes, "", { ...options, signal });
      return { ...book, format: "EPUB", originalFile };
    }
    case ".txt": {
      let text: string;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        throw new Error("无法读取教材，请确认文件为 UTF-8 编码的文本后重试。");
      }
      return { ...parseTextbook(text, ""), format: "TXT", originalFile };
    }
  }
}

function hasText(line: string): boolean {
  return line.trim() !== "";
}

function trimBlankLines(lines: string[]): string {
  const first = lines.findIndex(hasText);
  if (first === -1) {
    return "";
  }
  const last = lines.findLastIndex(hasText);
  return lines.slice(first, last + 1).join("\n");
}

export function parseTextbook(text: string, fallbackTitle: string): Textbook {
  if (!text.trim()) {
    throw new Error("教材文件为空，请选择包含正文的 TXT 文件。");
  }

  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const headings: { title: string; index: number }[] = [];
  for (const [index, line] of lines.entries()) {
    const title = line.trim();
    if (/^\d+(?:\.\d+)+\s+\S/.test(title)) {
      headings.push({ title, index });
    }
  }
  const firstHeading = headings[0];
  if (!firstHeading) {
    throw new Error("未找到带编号的小节标题，请将标题单独写在一行，例如「1.1 默认路由」。");
  }

  const sections = headings.map(({ title, index }, position) => ({
    title,
    body: trimBlankLines(lines.slice(index + 1, headings[position + 1]?.index)),
    startLine: index + 1,
  }));
  const beforeSections = lines.slice(0, firstHeading.index);
  const titleIndex = beforeSections.findIndex(hasText);
  const introIndex = beforeSections.findIndex((line, index) => index > titleIndex && hasText(line));
  if (introIndex >= 0) {
    sections.unshift({
      title: "前言",
      body: trimBlankLines(beforeSections.slice(introIndex)),
      startLine: introIndex + 1,
    });
  }
  return { title: beforeSections[titleIndex]?.trim() || fallbackTitle, sections };
}
