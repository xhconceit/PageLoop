import JSZip from "jszip";
import type { Textbook } from "./index";

type Format = "DOCX" | "EPUB";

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

export async function openArchive(buffer: ArrayBuffer, format: Format) {
  const unreadable = new Error(`${format} 文件无法读取，请检查文件是否损坏或加密。`);
  const zip = await JSZip.loadAsync(buffer).catch(() => {
    throw unreadable;
  });

  async function xml(path: string) {
    const entry = zip.file(path);
    if (!entry) {
      throw new Error(`${format} 文件不完整，缺少 ${path}。`);
    }
    const source = await entry.async("string").catch(() => {
      throw unreadable;
    });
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

export type Paragraph = { text: string; heading: boolean };
export type Chapter = { title?: string; paragraphs: Paragraph[] };

function appendChapter(
  sections: Textbook["sections"],
  chapter: Chapter,
  fallback: string,
  firstLine: number,
) {
  const intro = chapter.title || (chapter.paragraphs.some((p) => p.heading) ? "前言" : fallback);
  let current: Textbook["sections"][number] | undefined;
  let line = firstLine;
  for (const { text, heading } of chapter.paragraphs) {
    if (heading || !current) {
      current = { title: heading ? text : intro, body: "", startLine: line };
      sections.push(current);
    }
    if (!heading) {
      current.body += (current.body ? "\n" : "") + text;
    }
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
  for (const [index, chapter] of chapters.entries()) {
    const fallback = chapters.length === 1 ? "正文" : `第 ${index + 1} 章`;
    line = appendChapter(sections, chapter, fallback, line);
  }
  if (!sections.some((section) => section.body)) {
    throw new Error(`${format} 教材没有可读取的正文，请选择包含文字的文件。`);
  }
  return author ? { title, author, sections } : { title, sections };
}
