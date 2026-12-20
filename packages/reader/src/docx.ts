import {
  type ArchiveOptions,
  first,
  openArchive,
  type Paragraph,
  reflowBook,
} from "./book-archive";
import { numberedHeading } from "./headings";
import { IllustratedText, imagePath } from "./illustrations";
import type { Textbook } from "./textbook";

function attribute(element: Element | undefined, name = "val") {
  if (!element) {
    return "";
  }
  return Array.from(element.attributes).find((attr) => attr.localName === name)?.value ?? "";
}

function styleOf(element: Element, name: string) {
  if (/^(?:title|标题)$/i.test(name)) {
    return "title";
  }
  const level = attribute(first(element, "outlineLvl"));
  if (/^(?:heading|标题)\s*[1-9]$/i.test(name) || /^[0-8]$/.test(level)) {
    return "heading";
  }
  return "body";
}

function readStyles(document: XMLDocument | undefined) {
  const styles = new Map<string, ReturnType<typeof styleOf>>();
  for (const style of document?.getElementsByTagNameNS("*", "style") ?? []) {
    const id = attribute(style, "styleId");
    const kind = styleOf(style, attribute(first(style, "name")) || id);
    if (id && kind !== "body") {
      styles.set(id, kind);
    }
  }
  return styles;
}

function imageSources(relationships: XMLDocument | undefined, has: (path: string) => boolean) {
  const sources = new Map<string, string>();
  for (const rel of relationships?.getElementsByTagNameNS("*", "Relationship") ?? []) {
    const id = rel.getAttribute("Id");
    if (
      !id ||
      rel.getAttribute("TargetMode") === "External" ||
      !rel.getAttribute("Type")?.endsWith("/image")
    ) {
      continue;
    }
    const path = imagePath(
      rel.getAttribute("Target"),
      "https://docx.invalid/word/document.xml",
      has,
    );
    if (path) {
      sources.set(id, path);
    }
  }
  return sources;
}

function readDrawing(node: Element, line: IllustratedText, sources: Map<string, string>) {
  const id = attribute(first(node, "blip"), "embed") || attribute(first(node, "imagedata"), "id");
  const path = sources.get(id);
  if (path) {
    const props = first(node, "docPr") ?? first(node, "cNvPr");
    line.image(path, attribute(props, "descr") || attribute(props, "title"));
  }
}

function readRun(node: Element, line: IllustratedText, sources: Map<string, string>) {
  switch (node.localName) {
    case "t":
      line.append(node.textContent ?? "");
      return;
    case "tab":
      line.append("\t");
      return;
    case "br":
    case "cr":
      line.append("\n");
      return;
    case "del":
    case "moveFrom":
      return;
    case "drawing":
      readDrawing(node, line, sources);
      return;
    case "imagedata": {
      const path = sources.get(attribute(node, "id"));
      if (path) {
        line.image(path, attribute(node, "title"));
      }
      return;
    }
    case "Fallback": {
      // Word 可能同时提供 DrawingML 与旧版 VML。保留旧文本框，只显示一次插图。
      const choice = node.parentElement && first(node.parentElement, "Choice");
      const fallback = choice && first(choice, "blip") ? new Map<string, string>() : sources;
      for (const child of node.children) {
        readRun(child, line, fallback);
      }
      return;
    }
    default:
      for (const child of node.children) {
        readRun(child, line, sources);
      }
  }
}

function readRow(row: Element, sources: Map<string, string>) {
  const line = new IllustratedText();
  for (const cell of row.getElementsByTagNameNS("*", "tc")) {
    const part = new IllustratedText();
    for (const paragraph of cell.getElementsByTagNameNS("*", "p")) {
      readRun(paragraph, part, sources);
      part.append(" ");
    }
    part.trim();
    line.append(part.text, part.images);
    line.append("\t");
  }
  return line.trim();
}

function readBody(
  body: Element,
  styles: ReturnType<typeof readStyles>,
  sources: Map<string, string>,
) {
  const paragraphs: Paragraph[] = [];
  let title = "";
  function addParagraph(element: Element) {
    const line = new IllustratedText();
    readRun(element, line, sources);
    const { text, images } = line.trim();
    if (!text && !images.length) {
      return;
    }
    const id = attribute(first(element, "pStyle"));
    const style = styles.get(id) ?? styleOf(element, id);
    if (text && !title && !paragraphs.some((item) => item.text) && style === "title") {
      title = text;
      if (images.length) {
        paragraphs.push({
          text: "",
          heading: false,
          images: images.map((image) => ({ ...image, inline: false, offset: 0 })),
        });
      }
    } else {
      paragraphs.push({
        text,
        heading: Boolean(text) && (style === "heading" || numberedHeading(text)),
        images,
      });
    }
  }
  function visit(element: Element) {
    if (element.localName === "p") {
      addParagraph(element);
    } else if (element.localName === "tr") {
      const { text, images } = readRow(element, sources);
      if (text || images.length) {
        paragraphs.push({ text, images, heading: false });
      }
    } else if (element.localName !== "del" && element.localName !== "moveFrom") {
      for (const child of element.children) {
        visit(child);
      }
    }
  }
  visit(body);
  return { title, paragraphs };
}

export async function parseDocx(
  buffer: ArrayBuffer,
  fallbackTitle: string,
  options?: ArchiveOptions,
): Promise<Textbook> {
  const archive = await openArchive(buffer, "DOCX", options);
  const [document, styles, metadata] = await Promise.all([
    archive.xml("word/document.xml"),
    archive.has("word/styles.xml") ? archive.xml("word/styles.xml") : undefined,
    archive.has("docProps/core.xml") ? archive.xml("docProps/core.xml") : undefined,
  ]);
  const body = first(document, "body");
  if (!body) {
    throw new Error("DOCX 文档缺少正文。");
  }
  const rels = "word/_rels/document.xml.rels";
  const relationships =
    archive.has(rels) && (first(body, "drawing") || first(body, "pict"))
      ? await archive.xml(rels)
      : undefined;
  const { title, paragraphs } = readBody(
    body,
    readStyles(styles),
    imageSources(relationships, archive.has),
  );
  const bookTitle =
    title || (metadata && first(metadata, "title")?.textContent?.trim()) || fallbackTitle;
  const author = metadata && first(metadata, "creator")?.textContent?.trim();
  return reflowBook("DOCX", bookTitle, author, [{ paragraphs }], title ? 2 : 1);
}
