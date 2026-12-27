import { pageContent } from "./pdf-content.js";
import { fontReader, pdfString } from "./pdf-font.js";
import { LockedPdf, openPdf } from "./pdf-objects.js";
import { check } from "./pdf-syntax.js";
import { sequential } from "./sequence.js";

// PDF 的显示顺序取决于页树，而非对象编号或文件中的排列顺序。
function orderedPages({ catalog, resolve }) {
  const pages = [];
  const seen = new Set();
  function visit(node, parent, depth) {
    check(depth < 64 && !seen.has(node));
    seen.add(node);
    const page = {
      Resources: resolve(node.Resources) ?? parent.Resources,
      MediaBox: resolve(node.MediaBox) ?? parent.MediaBox,
      CropBox: resolve(node.CropBox) ?? parent.CropBox,
      Rotate: resolve(node.Rotate) ?? parent.Rotate,
    };
    if (node.Type === "/Page") {
      pages.push({ ...page, Contents: node.Contents });
      return;
    }
    const children = resolve(node.Kids);
    check(node.Type === "/Pages" && Array.isArray(children));
    const count = pages.length;
    for (const child of children) {
      visit(resolve(child), page, depth + 1);
    }
    check(pages.length - count === resolve(node.Count));
  }
  visit(resolve(catalog.Pages), {}, 0);
  return pages;
}

function section(content, number) {
  const { paragraphs } = content;
  const label = `第 ${number} 页`;
  const headings = paragraphs.filter(
    (line) =>
      /^\d+(?:\.\d+)+\s+\S/.test(line) ||
      /^第[零〇一二三四五六七八九十百千万两\d]+[章节篇部](?:$|[\s：:])/.test(line),
  );
  return {
    ...content,
    id: `sec-${number}`,
    title: headings[0] ?? label,
    lineNumber: number,
    lines: paragraphs.map(() => number),
    aliases: [label, ...headings.slice(1)],
  };
}

export async function readPdf(file, isCurrent = () => true, onProgress) {
  const sections = [];
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    check(isCurrent());
    const document = await openPdf(bytes, isCurrent);
    const { info, resolve } = document;
    const title =
      pdfString(resolve(info?.Title)).trim() ||
      file.name.replace(/\.pdf$/i, "").trim() ||
      "未命名教材";
    const author = pdfString(resolve(info?.Author)).trim();
    const font = fontReader(document);
    const pages = orderedPages(document);
    let lastYield = performance.now();
    let lastEmit = 0;
    onProgress?.({ stage: "pages", done: 0, total: pages.length });
    await sequential(pages, async (page) => {
      check(isCurrent());
      const content = await pageContent(document, page, font);
      sections.push(section(content, sections.length + 1));
      const now = performance.now();
      if (sections.length === 1 || sections.length === pages.length || now - lastEmit >= 80) {
        onProgress?.({ stage: "pages", done: sections.length, total: pages.length });
        lastEmit = now;
      }
      if (now - lastYield >= 24) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        lastYield = performance.now();
      }
    });
    check(isCurrent());
    if (!sections.length) {
      throw new RangeError();
    }
    return { title, ...(author ? { author } : {}), sections };
  } catch (error) {
    if (!isCurrent()) {
      return null;
    }
    if (error instanceof LockedPdf) {
      throw new Error("PDF 需要密码，请先解锁文件再导入。");
    }
    if (error instanceof RangeError && !error.message) {
      throw new Error("PDF 中没有页面，请选择包含页面的文件。");
    }
    throw new Error("无法读取这份 PDF，请确认文件格式正确且没有损坏。", { cause: error });
  }
}
