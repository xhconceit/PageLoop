export const bookExtensions = [".pdf", ".docx", ".epub", ".txt"] as const;

// 插图锚定在正文的 UTF-16 间隙，不占用字符。source 为包内路径或内联的静态 SVG。
export type BookImage = { offset: number; source: string | Blob; alt: string; inline: boolean };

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

export type Textbook = {
  title: string;
  author?: string;
  format?: "PDF" | "DOCX" | "EPUB" | "TXT";
  originalFile?: Blob;
  // PDF 按原始页码定位，其他格式按提取的正文行号定位。
  sections: {
    title: string;
    body: string;
    startLine: number;
    aliases?: string[];
    images?: BookImage[];
  }[];
};

// 格式解析器按需加载，打开资料库和阅读纯文本都不需要加载 PDF 或压缩包代码。
export async function parseBookFile(
  file: File,
  signal?: AbortSignal,
  options?: { purpose: "backup" },
): Promise<Textbook> {
  const extension = bookExtensions.find((suffix) => file.name.toLowerCase().endsWith(suffix));
  if (!extension) {
    throw new Error("请选择 PDF、DOCX、EPUB 或 TXT 教材。");
  }
  if (!file.size) {
    throw new Error("教材文件为空，请选择包含正文的文件。");
  }
  const title = file.name.slice(0, -extension.length).trim() || "未命名教材";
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
      const book = await parsePdf(bytes, title, signal);
      return { ...book, format: "PDF", originalFile };
    }
    case ".docx": {
      const { parseDocx } = await import("./docx");
      const book = await parseDocx(bytes, title, { ...options, signal });
      return { ...book, format: "DOCX", originalFile };
    }
    case ".epub": {
      const { parseEpub } = await import("./epub");
      const book = await parseEpub(bytes, title, { ...options, signal });
      return { ...book, format: "EPUB", originalFile };
    }
    case ".txt": {
      let text: string;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        throw new Error("无法读取教材，请确认文件为 UTF-8 编码的文本后重试。");
      }
      return { ...parseTextbook(text, title), format: "TXT", originalFile };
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
