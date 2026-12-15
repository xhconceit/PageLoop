import {
  type ArchiveOptions,
  first,
  openArchive,
  type Paragraph,
  reflowBook,
} from "./book-archive";
import { numberedHeading } from "./headings";
import type { Textbook } from "./index";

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

function readRun(node: Element): string {
  switch (node.localName) {
    case "t":
      return node.textContent ?? "";
    case "tab":
      return "\t";
    case "br":
    case "cr":
      return "\n";
    case "del":
    case "moveFrom":
    case "drawing":
      return "";
    default:
      return Array.from(node.children, readRun).join("");
  }
}

function readRow(row: Element) {
  return Array.from(row.getElementsByTagNameNS("*", "tc"), (cell) =>
    Array.from(cell.getElementsByTagNameNS("*", "p"), readRun).join(" ").trim(),
  )
    .join("\t")
    .trim();
}

function readBody(body: Element, styles: ReturnType<typeof readStyles>) {
  const paragraphs: Paragraph[] = [];
  let title = "";
  function addParagraph(element: Element) {
    const text = readRun(element).trim();
    if (!text) {
      return;
    }
    const id = attribute(first(element, "pStyle"));
    const style = styles.get(id) ?? styleOf(element, id);
    if (!title && !paragraphs.length && style === "title") {
      title = text;
    } else {
      paragraphs.push({ text, heading: style === "heading" || numberedHeading(text) });
    }
  }
  function visit(element: Element) {
    if (element.localName === "p") {
      addParagraph(element);
    } else if (element.localName === "tr") {
      const text = readRow(element);
      if (text) {
        paragraphs.push({ text, heading: false });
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
  const { title, paragraphs } = readBody(body, readStyles(styles));
  const bookTitle =
    title || (metadata && first(metadata, "title")?.textContent?.trim()) || fallbackTitle;
  const author = metadata && first(metadata, "creator")?.textContent?.trim();
  return reflowBook("DOCX", bookTitle, author, [{ paragraphs }], title ? 2 : 1);
}
