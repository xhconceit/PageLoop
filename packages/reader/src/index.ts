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

export async function parseBookFile(file: File, signal?: AbortSignal): Promise<Textbook> {
  const extension = bookExtension(file.name);
  const bytes = await file.arrayBuffer().catch(() => {
    throw new Error("无法读取教材，请重新选择文件。");
  });
  const book = await parseContent(bytes, extension, file.type, signal);
  return withTitle(book, file.name, extension);
}

// 相同格式的并发读取共享解析任务。任务结束后由使用方持有正文。
export function createBookParser(read: () => Promise<Uint8Array<ArrayBuffer>>) {
  const parsed = new Map<BookExtension, Promise<Textbook>>();
  return async (fileName: string) => {
    const extension = bookExtension(fileName);
    let content = parsed.get(extension);
    if (!content) {
      content = read()
        .then((bytes) => {
          // PDF.js 会转移缓冲区。其余格式可直接使用完整的共享缓冲区。
          const buffer =
            extension === ".pdf" || bytes.byteLength !== bytes.buffer.byteLength
              ? new Uint8Array(bytes).buffer
              : bytes.buffer;
          return parseContent(buffer, extension);
        })
        .finally(() => {
          parsed.delete(extension);
        });
      parsed.set(extension, content);
    }
    return withTitle(await content, fileName, extension);
  };
}

// 打开教材时才加载对应格式的解析器。
async function parseContent(
  bytes: ArrayBuffer,
  extension: BookExtension,
  type = "",
  signal?: AbortSignal,
): Promise<Textbook> {
  if (!bytes.byteLength) {
    throw new Error("教材文件为空，请选择包含正文的文件。");
  }
  signal?.throwIfAborted();
  // 选中的文件可能在导入后被移动，PDF 解析器也会接管字节。先保留副本供保存和原页阅读复用。
  const originalFile = new Blob([bytes], {
    type: extension === ".pdf" ? "application/pdf" : type,
  });
  switch (extension) {
    case ".pdf": {
      const { parsePdf } = await import("./pdf");
      const book = await parsePdf(bytes, "", signal);
      return { ...book, format: "PDF", originalFile };
    }
    case ".docx": {
      const { parseDocx } = await import("./docx");
      const book = await parseDocx(bytes, "", { signal });
      return { ...book, format: "DOCX", originalFile };
    }
    case ".epub": {
      const { parseEpub } = await import("./epub");
      const book = await parseEpub(bytes, "", { signal });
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
