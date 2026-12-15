import {
  type ArchiveOptions,
  type Chapter,
  first,
  openArchive,
  type Paragraph,
  reflowBook,
} from "./book-archive";
import { numberedHeading } from "./headings";
import type { Textbook } from "./index";

const root = "https://epub.invalid/";
const textTypes = new Set(["application/xhtml+xml", "text/html", "application/xml"]);

function localPath(href: string, base = root) {
  try {
    const url = new URL(href, base);
    if (url.origin === new URL(root).origin && url.protocol === "https:") {
      return decodeURIComponent(url.pathname.slice(1));
    }
  } catch {
    throw new Error("EPUB 章节路径无效。");
  }
  throw new Error("教材章节必须位于 EPUB 文件中。");
}

// 按阅读顺序逐章展开。拒绝某章时后面的章节尚未启动解压。
async function* chapterDocuments(
  opf: XMLDocument,
  packagePath: string,
  archive: Awaited<ReturnType<typeof openArchive>>,
) {
  const manifest = first(opf, "manifest");
  const spine = first(opf, "spine");
  if (!manifest || !spine) {
    throw new Error("EPUB 缺少章节索引。");
  }
  const items = new Map(Array.from(manifest.children, (item) => [item.getAttribute("id"), item]));
  for (const ref of spine.getElementsByTagNameNS("*", "itemref")) {
    const id = ref.getAttribute("idref");
    const item = id && items.get(id);
    if (!item) {
      throw new Error("EPUB 章节索引无效。");
    }
    const type = item.getAttribute("media-type");
    if (type && !textTypes.has(type)) {
      continue;
    }
    const href = item.getAttribute("href")?.trim();
    if (!href) {
      throw new Error("EPUB 章节缺少路径。");
    }
    yield archive.xml(localPath(href, new URL(packagePath, root).href));
  }
}

const ignored = new Set([
  "script",
  "style",
  "noscript",
  "svg",
  "annotation",
  "annotation-xml",
  "iframe",
  "object",
  "template",
]);
const blocks = new Set([
  "p",
  "div",
  "section",
  "article",
  "li",
  "tr",
  "blockquote",
  "pre",
  "figcaption",
  "br",
]);

function hidden(element: Element) {
  return (
    ignored.has(element.localName.toLowerCase()) ||
    element.hasAttribute("hidden") ||
    /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(element.getAttribute("style") || "")
  );
}

function readChapter(document: XMLDocument): Chapter {
  const paragraphs: Paragraph[] = [];
  const body = first(document, "body");
  const title = first(document, "title")?.textContent?.trim() || "";
  let buffer = "";
  function flush(heading: boolean, row = false) {
    const text = buffer.replace(/\s+/g, " ").trim();
    if (text) {
      paragraphs.push({ text, heading: heading || (!row && numberedHeading(text)) });
    }
    buffer = "";
  }
  function visit(node: Node, heading = false) {
    if (node instanceof Text) {
      buffer += node.data;
      return;
    }
    if (!(node instanceof Element) || hidden(node)) {
      return;
    }
    const name = node.localName.toLowerCase();
    const header = /^h[1-6]$/.test(name);
    const childHeading = header || heading;
    const block = header || blocks.has(name);
    if (block) {
      flush(heading);
    }
    for (const child of node.childNodes) {
      visit(child, childHeading);
    }
    if (block) {
      flush(childHeading, name === "tr");
    } else if (["td", "th"].includes(name)) {
      buffer += " ";
    }
  }
  if (body) {
    visit(body);
    flush(false);
  }
  return { title, paragraphs };
}

export async function parseEpub(
  buffer: ArrayBuffer,
  fallbackTitle: string,
  options?: ArchiveOptions,
): Promise<Textbook> {
  const archive = await openArchive(buffer, "EPUB", options);
  const container = await archive.xml("META-INF/container.xml");
  const path = first(container, "rootfile")?.getAttribute("full-path");
  if (!path) {
    throw new Error("EPUB 缺少目录。");
  }
  const opf = await archive.xml(localPath(path));
  const title = first(opf, "title")?.textContent?.trim() || fallbackTitle;
  const author = first(opf, "creator")?.textContent?.trim();
  const chapters: Chapter[] = [];
  for await (const chapter of chapterDocuments(opf, path, archive)) {
    chapters.push(readChapter(chapter));
  }
  return reflowBook("EPUB", title, author, chapters);
}
