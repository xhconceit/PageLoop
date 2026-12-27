import { openArchive } from "./archive.js";
import { stageImage } from "./media.js";
import { sequential } from "./sequence.js";
import { diagramBlob } from "./static-diagram.js";

const nodes = (root, name) => Array.from(root?.getElementsByTagNameNS("*", name) ?? []);
const first = (root, name) => root?.getElementsByTagNameNS("*", name)[0];
const attr = (node, name = "val") =>
  Array.from(node?.attributes ?? []).find((a) => a.localName === name)?.value ?? "";
const content = (root, name) => first(root, name)?.textContent.trim() ?? "";
const numbered = (s) =>
  /^\d+(?:\.\d+)+\s+\S|^第[零〇一二三四五六七八九十百千万两\d]+[章节篇部](?:$|[\s：:])/.test(s);

function localPath(source, base = "") {
  if (!source || /^(?:[a-z][\w+.-]*:|\/\/)|\\/i.test(source.trim())) {
    return "";
  }
  const parts = source.startsWith("/") ? [] : base.split("/").slice(0, -1);
  let decoded;
  try {
    decoded = decodeURIComponent(source.split(/[?#]/)[0]);
  } catch {
    return "";
  }
  for (const part of decoded.split("/")) {
    if (part === "..") {
      if (!parts.length) {
        return "";
      }
      parts.pop();
    } else if (part && part !== ".") {
      parts.push(part);
    }
  }
  return parts.join("/");
}

function xmlReader(archive) {
  return async (path) => {
    const text = await archive.text(path);
    if (/<!ENTITY\s/i.test(text)) {
      throw new Error("教材含有无法安全展开的自定义实体。");
    }
    // 只读取惰性的 XML，不把教材中的标记或外部引用插入页面。
    const xml = new DOMParser().parseFromString(
      text.replaceAll("&nbsp;", "&#160;"),
      "application/xml",
    );
    if (first(xml, "parsererror")) {
      throw new Error("教材文档不完整，请检查文件是否损坏。");
    }
    return xml;
  };
}

function skipEpubElement(el, depth) {
  return (
    !(el instanceof Element) ||
    depth > 256 ||
    el.hasAttribute("hidden") ||
    /display\s*:\s*none|visibility\s*:\s*hidden/i.test(attr(el, "style")) ||
    /^(script|style|noscript|annotation|annotation-xml|iframe|object|template)$/i.test(el.localName)
  );
}

// 插图不占原文字符。去掉段首、段尾空白时同步调整锚点，独占一段的图片仍按段号排列。
function paragraphText(text, images) {
  const value = text.trim();
  const leading = text.length - text.trimStart().length;
  for (const image of images) {
    if (value) {
      image.offset = Math.min(value.length, Math.max(0, image.offset - leading));
    } else {
      delete image.offset;
    }
  }
  return value;
}

function readChapter(doc, path, archive) {
  const paragraphs = [];
  let text = "";
  let images = [];
  function flush(heading, table = false) {
    const value = paragraphText(text, images);
    if (value || images.length) {
      paragraphs.push({ text: value, heading: heading || (!table && numbered(value)), images });
    }
    text = "";
    images = [];
  }
  function appendImage(el, name) {
    const src = name === "svg" ? el : localPath(attr(el, name === "img" ? "src" : "href"), path);
    if (src && (name === "svg" || archive.has(src))) {
      const alt =
        attr(el, "alt") || attr(el, "aria-label") || attr(el, "title") || content(el, "title");
      images.push({ src, offset: text.length, alt, ...(name === "svg" ? { path } : {}) });
    }
  }
  function visit(el, heading = false, depth = 0) {
    if (el instanceof Text) {
      text += el.data.replace(/\s+/g, " ").replace(/^ /, text.endsWith(" ") ? "" : " ");
      return;
    }
    if (skipEpubElement(el, depth)) {
      return;
    }
    const name = el.localName.toLowerCase();
    if (name === "svg" || name === "img" || name === "image") {
      appendImage(el, name);
      return;
    }
    visitContent(el, name, heading, depth);
  }
  function visitContent(el, name, heading, depth) {
    const header = /^h[1-6]$/.test(name);
    const block =
      header || /^(p|div|section|article|li|tr|blockquote|pre|figcaption|br)$/.test(name);
    const inHeading = heading || header;
    if (block) {
      flush(heading);
    }
    for (const child of el.childNodes) {
      visit(child, inHeading, depth + 1);
    }
    if (block) {
      flush(inHeading, name === "tr");
    } else if (name === "td" || name === "th") {
      text += " ";
    }
  }
  visit(first(doc, "body"));
  flush(false);
  return { paragraphs, title: content(doc, "title") };
}

async function epub(archive, xml) {
  const container = await xml("META-INF/container.xml");
  const path = localPath(attr(first(container, "rootfile"), "full-path"));
  const opf = await xml(path);
  const items = new Map(nodes(first(opf, "manifest"), "item").map((i) => [attr(i, "id"), i]));
  const chapters = [];
  await sequential(nodes(first(opf, "spine"), "itemref"), async (ref) => {
    const item = items.get(attr(ref, "idref"));
    const src = localPath(attr(item, "href"), path);
    if (!src || !archive.has(src)) {
      throw new Error("EPUB 缺少目录中引用的章节，请选择完整的教材。");
    }
    const type = attr(item, "media-type");
    if (type.startsWith("image/")) {
      chapters.push({ imageSpine: true, paragraphs: [{ text: "", images: [{ src, alt: "" }] }] });
    } else if (!type || /^(application\/xhtml\+xml|text\/html|application\/xml)$/.test(type)) {
      chapters.push(readChapter(await xml(src), src, archive));
    }
  });
  return { title: content(opf, "title"), author: content(opf, "creator"), chapters, start: 1 };
}

function wordStyles(doc) {
  const styles = new Map();
  for (const style of nodes(doc, "style")) {
    const id = attr(style, "styleId");
    styles.set(
      id,
      /^[0-8]$/.test(attr(first(style, "outlineLvl")))
        ? "heading1"
        : attr(first(style, "name")) || id,
    );
  }
  return styles;
}

function wordImages(doc, archive) {
  const rels = new Map();
  for (const rel of nodes(doc, "Relationship")) {
    if (attr(rel, "Type").endsWith("/image") && attr(rel, "TargetMode") !== "External") {
      const path = localPath(attr(rel, "Target"), "word/document.xml");
      if (archive.has(path)) {
        rels.set(attr(rel, "Id"), path);
      }
    }
  }
  return rels;
}

function readWordParagraph(node, row, rels) {
  let text = "";
  const images = [];
  function appendImage(el) {
    const src = rels.get(attr(first(el, "blip"), "embed") || attr(el, "id"));
    const props = first(el, "docPr") ?? first(el, "cNvPr") ?? el;
    if (src) {
      images.push({ src, offset: text.length, alt: attr(props, "descr") || attr(props, "title") });
    }
  }
  function visit(el) {
    switch (el.localName) {
      case "t":
        text += el.textContent;
        return;
      case "tab":
        text += "\t";
        return;
      case "br":
      case "cr":
        text += "\n";
        return;
      case "moveFrom":
      case "del":
        return;
      case "Fallback":
        if (first(el.parentElement, "blip")) {
          return;
        }
        break;
      case "drawing":
      case "imagedata":
        appendImage(el);
        return;
    }
    for (const child of el.children) {
      visit(child);
    }
    if (row && el.localName === "tc") {
      text = `${text.trimEnd()}\t`;
    } else if (row && el.localName === "p") {
      text += " ";
    }
  }
  visit(node);
  return { text: paragraphText(text, images), images };
}

async function docx(archive, xml) {
  const optional = (name) => (archive.has(name) ? xml(name) : undefined);
  const body = first(await xml("word/document.xml"), "body");
  if (!body) {
    throw new Error("DOCX 缺少正文。");
  }
  const styles = wordStyles(await optional("word/styles.xml"));
  const rels = wordImages(await optional("word/_rels/document.xml.rels"), archive);
  const paragraphs = [];
  let title = "";
  function addParagraph(node, row) {
    const { text: value, images } = readWordParagraph(node, row, rels);
    let text = value;
    const id = attr(first(node, "pStyle"));
    const style = styles.get(id) ?? id;
    if (
      text &&
      !row &&
      !title &&
      !paragraphs.some((p) => p.text) &&
      /^(title|标题)$/i.test(style)
    ) {
      title = text;
      text = "";
    }
    if (text || images.length) {
      const heading =
        !row &&
        (/^(heading|标题)\s*[1-9]$/i.test(style) ||
          numbered(text) ||
          /^[0-8]$/.test(attr(first(node, "outlineLvl"))));
      paragraphs.push({ text, heading, images });
    }
  }
  function walk(el) {
    if (el.localName === "p" || el.localName === "tr") {
      addParagraph(el, el.localName === "tr");
    } else if (!["del", "moveFrom"].includes(el.localName)) {
      for (const child of el.children) {
        walk(child);
      }
    }
  }
  walk(body);
  const metadata = await optional("docProps/core.xml");
  return {
    title: title || content(metadata, "title"),
    author: content(metadata, "creator"),
    chapters: [{ paragraphs }],
    start: title ? 2 : 1,
  };
}

function startSection(state, title) {
  const part = {
    id: `sec-${state.sections.length + 1}`,
    title,
    paragraphs: [],
    lineNumber: state.line,
    lines: [],
    images: [],
  };
  state.sections.push(part);
  return part;
}

function chapterIntro({ title, paragraphs }, number, count) {
  if (title) {
    return title;
  }
  if (paragraphs.some((p) => p.heading)) {
    return "前言";
  }
  return count === 1 ? "正文" : `第 ${number} 章`;
}

function appendText(state, current, { text, heading }, intro) {
  if (heading || !current) {
    current = startSection(state, heading ? text : intro);
    current.images.push(...state.leading.splice(0));
  }
  if (!heading) {
    current.lines.push(state.line);
    current.paragraphs.push(text);
  }
  state.line += text.split("\n").length;
  return current;
}

function appendChapter(state, paragraphs, intro) {
  let current;
  for (const item of paragraphs) {
    if (item.text) {
      current = appendText(state, current, item, intro);
    }
    for (const image of item.images) {
      if (item.heading || !item.text) {
        delete image.offset;
      }
      (current?.images ?? state.leading).push({ ...image, after: current?.paragraphs.length ?? 0 });
    }
  }
}

function appendImageChapters(state, chapters) {
  for (const { title, paragraphs } of chapters) {
    const images = paragraphs.flatMap((p) => p.images);
    if (images.length) {
      const section = startSection(state, title || `第 ${state.sections.length + 1} 章`);
      section.images = images.map((img) => ({ ...img, after: 0 }));
      state.line++;
    }
  }
}

function sectionsOf({ chapters, start }) {
  const state = { sections: [], leading: [], line: start };
  const count = chapters.filter((c) => !c.imageSpine).length;
  let number = 0;
  for (const chapter of chapters) {
    if (!chapter.imageSpine) {
      number++;
    }
    appendChapter(state, chapter.paragraphs, chapterIntro(chapter, number, count));
  }

  // 章首图片随下一节显示，书末图片接在末节。纯图教材按原章节拆分。
  const last = state.sections.at(-1);
  if (last) {
    for (const image of state.leading) {
      last.images.push({ ...image, after: last.paragraphs.length });
    }
  } else {
    appendImageChapters(state, chapters);
  }
  return state.sections;
}

function* illustrations(sections) {
  for (const section of sections) {
    for (const image of section.images) {
      yield { section, image };
    }
    if (!section.images.length) {
      delete section.images;
    }
  }
}

async function readPicture(archive, xml, src, path) {
  if (typeof src === "string" && !/\.svg$/i.test(src)) {
    return { blob: new Blob([await archive.bytes(src)]) };
  }
  const inline = src instanceof Element;
  const svg = inline ? src : (await xml(src)).documentElement;
  // EPUB 封面常用 SVG 包裹一张位图。只读取本书内的位图，不递归跟随其他 SVG。
  const raster = localPath(attr(first(svg, "image"), "href"), inline ? path : src);
  if (raster && archive.has(raster) && !/\.svg$/i.test(raster)) {
    return { blob: new Blob([await archive.bytes(raster)]) };
  }
  return diagramBlob(svg);
}

async function stageImages(archive, xml, sections, isCurrent) {
  const images = new Map();
  await sequential(illustrations(sections), async ({ section, image }) => {
    const { src, path } = image;
    delete image.src;
    delete image.path;
    if (!isCurrent()) {
      throw new DOMException("已取消读取。", "AbortError");
    }
    try {
      if (!images.has(src)) {
        images.set(src, await readPicture(archive, xml, src, path));
      }
      const { blob, width } = images.get(src);
      image.key = await stageImage(section, blob);
      if (width) {
        image.width = width;
      }
    } catch (error) {
      if (error.name === "AbortError" || !isCurrent()) {
        throw error;
      }
      image.unavailable = true;
    }
  });
}

export async function readReflow(file, format, isCurrent) {
  const archive = await openArchive(file, isCurrent);
  const xml = xmlReader(archive);
  const book = await (format === "DOCX" ? docx : epub)(archive, xml);
  const sections = sectionsOf(book);
  await stageImages(archive, xml, sections, isCurrent);
  if (!sections.some((s) => s.paragraphs.length || s.images?.some((image) => image.key))) {
    throw new Error(`${format} 教材没有可读取的正文或插图。`);
  }
  return { title: book.title || file.name.replace(/\.[^.]+$/, ""), author: book.author, sections };
}
