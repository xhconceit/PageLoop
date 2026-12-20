import JSZip from "jszip";
import type { BookImage, Textbook } from "./textbook";

type Format = "DOCX" | "EPUB";
export type ArchiveOptions = { signal?: AbortSignal | undefined; purpose?: "backup" };

// JSZip 3.10 的声明缺少公开的逐文件流接口，沿用库提供的 StreamHelper 类型。
// https://stuk.github.io/jszip/documentation/api_zipobject/internal_stream.html
type StreamEntry = JSZip.JSZipObject & {
  internalStream(type: "uint8array"): JSZip.JSZipStreamHelper<Uint8Array>;
};

export function supportsStream(entry: JSZip.JSZipObject): entry is StreamEntry {
  return "internalStream" in entry && typeof entry.internalStream === "function";
}

const maxEntries = 4096;
const maxReads = 4096;
const fileBytes = 16 * 1024 * 1024;
const bookBytes = 64 * 1024 * 1024;

// JSZip 会先创建全部条目并合并同名项。在加载前按普通 ZIP 的目录记录核对数量，
// 不能只信任末尾的声明值，也不能等到解压后再统计文件名。
function checkDirectory(buffer: ArrayBuffer, format: Format, unreadable: Error) {
  const data = new DataView(buffer);
  // 目录尾记录长 22 字节，注释最长 65535 字节。
  const min = Math.max(0, data.byteLength - 22 - 0xffff);
  let end = data.byteLength - 4;
  while (end >= min && data.getUint32(end, true) !== 0x06054b50) {
    end--;
  }
  if (end < min || end + 22 > data.byteLength) {
    throw unreadable;
  }
  const count = data.getUint16(end + 10, true);
  const size = data.getUint32(end + 12, true);
  const offset = data.getUint32(end + 16, true);
  if (
    data.getUint32(end + 4, true) !== 0 ||
    data.getUint16(end + 8, true) !== count ||
    count === 0xffff ||
    size === 0xffff_ffff ||
    offset === 0xffff_ffff
  ) {
    throw new Error(`${format} 不支持分卷或 ZIP64 目录，请另存为普通文档后重试。`);
  }
  if (count > maxEntries) {
    throw new Error(`${format} 内部条目超过 ${maxEntries} 个，请拆分教材后重试。`);
  }
  let cursor = end - size;
  if (cursor < offset) {
    throw unreadable;
  }
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > end || data.getUint32(cursor, true) !== 0x02014b50) {
      throw unreadable;
    }
    // 固定头、文件名、扩展字段和注释。
    cursor +=
      46 +
      data.getUint16(cursor + 28, true) +
      data.getUint16(cursor + 30, true) +
      data.getUint16(cursor + 32, true);
  }
  if (cursor !== end) {
    throw unreadable;
  }
}

export function first(parent: Document | Element, name: string) {
  return parent.getElementsByTagNameNS("*", name)[0];
}

// 部分 EPUB 2 章节使用 &nbsp; 等命名字符。只把字符名交给 HTML 解析器，
// 用数字引用补回 XML，不把不受信任的章节作为网页加载。
function expandCharacters(source: string) {
  const names = new Map<string, string>();
  const parser = new DOMParser();
  return source.replace(/&[a-zA-Z][a-zA-Z0-9]*;/g, (entity) => {
    const known = names.get(entity);
    if (known) {
      return known;
    }
    const value = parser.parseFromString(entity, "text/html").body.textContent;
    const numeric = Array.from(value, (char) => `&#${char.codePointAt(0)};`).join("");
    names.set(entity, numeric);
    return numeric;
  });
}

export async function openArchive(buffer: ArrayBuffer, format: Format, options?: ArchiveOptions) {
  const signal = options?.signal;
  signal?.throwIfAborted();
  const unreadable = new Error(`${format} 文件无法读取，请检查文件是否损坏或加密。`);
  // 备份试读有独立的资源上限，普通导入和旧库启动仍允许 JSZip 能读取的教材。
  const backup = options?.purpose === "backup";
  if (backup) {
    checkDirectory(buffer, format, unreadable);
  }
  const zip = await JSZip.loadAsync(buffer).catch(() => {
    throw unreadable;
  });
  signal?.throwIfAborted();
  let total = 0;
  let reads = 0;

  function readXml(entry: StreamEntry) {
    let bytes = 0;
    function checkBytes(size: number) {
      if (!backup) {
        return;
      }
      bytes += size;
      total += size;
      if (bytes > fileBytes || total > bookBytes) {
        const limit = bytes > fileBytes ? "单项 16 MiB" : "全书 64 MiB";
        return new Error(`${format} 的 XML 展开后超过${limit}，请拆分教材后重试。`);
      }
    }
    return new Promise<string>((resolve, reject) => {
      const stream = entry.internalStream("uint8array");
      const decoder = new TextDecoder();
      const parts: string[] = [];
      let stopped = false;
      function stop(reason: unknown) {
        stopped = true;
        stream.pause();
        reject(reason);
      }
      stream
        .on("data", (chunk) => {
          if (stopped) {
            return;
          }
          if (signal?.aborted) {
            return stop(signal.reason);
          }
          const error = checkBytes(chunk.byteLength);
          if (error) {
            return stop(error);
          }
          parts.push(decoder.decode(chunk, { stream: true }));
        })
        .on("error", () => reject(unreadable))
        .on("end", () => {
          if (!stopped) {
            parts.push(decoder.decode());
            resolve(parts.join(""));
          }
        })
        .resume();
    });
  }

  async function xml(path: string) {
    signal?.throwIfAborted();
    if (backup && ++reads > maxReads) {
      throw new Error(`${format} 的 XML 读取超过 ${maxReads} 次，请拆分教材后重试。`);
    }
    const entry = zip.file(path);
    if (!entry) {
      throw new Error(`${format} 文件不完整，缺少 ${path}。`);
    }
    if (!supportsStream(entry)) {
      throw unreadable;
    }
    const source = await readXml(entry);
    signal?.throwIfAborted();
    if (/<!ENTITY\s/i.test(source)) {
      throw new Error(`${format} 文档包含不支持的自定义实体。`);
    }
    // 只遍历独立的 XML 文档，不将书中的节点或标记插入阅读页。
    const parser = new DOMParser();
    let document = parser.parseFromString(source, "application/xml");
    if (format === "EPUB" && first(document, "parsererror") && source.includes("&")) {
      document = parser.parseFromString(expandCharacters(source), "application/xml");
    }
    if (first(document, "parsererror")) {
      throw new Error(`${format} 文档无法解析，请检查文件是否损坏。`);
    }
    return document;
  }

  return { xml, has: (path: string) => Boolean(zip.file(path)) };
}

export type Paragraph = { text: string; heading: boolean; images: BookImage[] };
export type Chapter = { title?: string; paragraphs: Paragraph[]; imageSpine?: boolean };

type Section = Textbook["sections"][number];

function insertImages(section: Section, images: BookImage[]) {
  for (const image of images) {
    section.images ??= [];
    section.images.push({ ...image, offset: section.body.length + image.offset });
  }
}

function appendParagraph(section: Section, { heading, images, text }: Paragraph) {
  if (heading) {
    insertImages(
      section,
      images.map((image) => ({ ...image, inline: false, offset: 0 })),
    );
    return;
  }
  if (section.body) {
    section.body += "\n";
  }
  insertImages(section, images);
  section.body += text;
}

function appendIllustrations(
  section: Section | undefined,
  images: BookImage[],
  leading: BookImage[],
) {
  if (section) {
    insertImages(section, images);
    return;
  }
  for (const image of images) {
    leading.push(image);
  }
}

function appendChapter(
  sections: Textbook["sections"],
  chapter: Chapter,
  fallback: string,
  firstLine: number,
  leading: BookImage[],
) {
  const intro = chapter.title || (chapter.paragraphs.some((p) => p.heading) ? "前言" : fallback);
  let current: Textbook["sections"][number] | undefined;
  let line = firstLine;
  for (const paragraph of chapter.paragraphs) {
    const { text, heading, images } = paragraph;
    // 原本跳过的封面和纯图段落不新增行号或小节，保留原有题库关联和学习记录。
    if (!text) {
      appendIllustrations(current, images, leading);
      continue;
    }
    if (heading || !current) {
      current = { title: heading ? text : intro, body: "", startLine: line };
      sections.push(current);
      insertImages(current, leading);
      leading.length = 0;
    }
    appendParagraph(current, paragraph);
    line += text.split("\n").length;
  }
  return line;
}

export function reflowBook(
  format: Format,
  title: string,
  author: string | undefined,
  chapters: Chapter[],
  firstLine = 1,
): Textbook {
  const sections: Textbook["sections"] = [];
  let line = firstLine;
  const leading: BookImage[] = [];
  const count = chapters.filter((chapter) => !chapter.imageSpine).length;
  let index = 0;
  for (const chapter of chapters) {
    if (!chapter.imageSpine) {
      index++;
    }
    const fallback = count === 1 ? "正文" : `第 ${index} 章`;
    line = appendChapter(sections, chapter, fallback, line, leading);
  }
  const last = sections.at(-1);
  if (last) {
    insertImages(last, leading);
  } else {
    // 纯图教材没有旧文字锚点，每个图文档按阅读顺序单独翻阅。
    for (const chapter of chapters) {
      const images = chapter.paragraphs.flatMap((item) => item.images);
      if (images.length) {
        sections.push({
          title: chapter.title || `第 ${sections.length + 1} 章`,
          body: "",
          startLine: line++,
          images,
        });
      }
    }
  }
  if (!sections.some((section) => section.body || section.images?.length)) {
    throw new Error(`${format} 教材没有可读取的正文，请选择包含文字或插图的文件。`);
  }
  return author ? { title, author, sections } : { title, sections };
}
