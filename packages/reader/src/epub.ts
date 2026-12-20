import {
  type ArchiveOptions,
  type Chapter,
  first,
  openArchive,
  type Paragraph,
  reflowBook,
} from "./book-archive";
import { numberedHeading } from "./headings";
import { IllustratedText, imagePath, staticSvg, svgImageHref } from "./illustrations";
import type { Textbook } from "./textbook";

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

function pictureChapter(source: string): Chapter {
  return {
    imageSpine: true,
    paragraphs: [
      { text: "", heading: false, images: [{ source, alt: "", inline: false, offset: 0 }] },
    ],
  };
}

function* readingOrder(opf: XMLDocument) {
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
    yield item;
  }
}

// 按阅读顺序逐章展开。拒绝某章时后面的章节尚未启动解压。
async function* readSpine(
  opf: XMLDocument,
  packagePath: string,
  archive: Awaited<ReturnType<typeof openArchive>>,
) {
  const base = new URL(packagePath, root).href;
  for (const item of readingOrder(opf)) {
    const type = item.getAttribute("media-type");
    const href = item.getAttribute("href")?.trim() ?? null;
    if (type && !textTypes.has(type)) {
      const source = type.startsWith("image/") && imagePath(href, base, archive.has);
      if (source) {
        yield pictureChapter(source);
      }
      continue;
    }
    if (!href) {
      throw new Error("EPUB 章节缺少路径。");
    }
    const document = archive.xml(localPath(href, base));
    yield document.then((chapter) => readChapter(chapter, new URL(href, base).href, archive.has));
  }
}

const ignored = new Set([
  "script",
  "style",
  "noscript",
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

type FindImage = (href: string | null) => string | undefined;

function addPicture(el: Element, line: IllustratedText, find: FindImage) {
  if (el.localName !== "svg") {
    const path = find(el.getAttribute("src"));
    if (path) {
      line.image(path, el.getAttribute("alt")?.trim() || el.getAttribute("title")?.trim() || "");
    }
    return;
  }
  const raster = el.getElementsByTagNameNS("*", "image");
  for (const image of raster) {
    const path = find(svgImageHref(image));
    if (path && !hidden(image)) {
      line.image(path, image.getAttribute("aria-label") ?? "");
    }
  }
  if (!raster.length) {
    const vector = staticSvg(el);
    if (vector) {
      line.image(vector, first(el, "title")?.textContent?.trim() ?? "");
    }
  }
}

function readChapter(document: XMLDocument, base: string, has: (path: string) => boolean): Chapter {
  const paragraphs: Paragraph[] = [];
  const body = first(document, "body");
  const title = first(document, "title")?.textContent?.trim() || "";
  const find = (href: string | null) => imagePath(href, base, has);
  let line = new IllustratedText();
  function append(text: string) {
    const chunk = text.replace(/\s+/g, " ");
    line.append(line.text.endsWith(" ") ? chunk.trimStart() : chunk);
  }
  function flush(heading: boolean, row = false) {
    const { text, images } = line.trim();
    if (text || images.length) {
      paragraphs.push({
        text,
        images,
        heading: Boolean(text) && (heading || (!row && numberedHeading(text))),
      });
    }
    line = new IllustratedText();
  }
  function visit(node: Node, heading = false) {
    if (node instanceof Text) {
      append(node.data);
    } else if (node instanceof Element && !hidden(node)) {
      visitElement(node, heading);
    }
  }
  function visitElement(node: Element, heading: boolean) {
    const name = node.localName.toLowerCase();
    if (name === "img" || name === "svg") {
      addPicture(node, line, find);
      return;
    }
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
      append(" ");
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
  for await (const chapter of readSpine(opf, path, archive)) {
    chapters.push(chapter);
  }
  return reflowBook("EPUB", title, author, chapters);
}
