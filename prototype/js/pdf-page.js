import { setFeedbackRole } from "./ui/feedback.js";
import { mediaBlob } from "./media.js";
import { routingSheet, routingSheetSync } from "./reading-routing.js";

// 原版画布与可选中文字使用相同字形，保持测量和选区一致。
const pdfFont = getComputedStyle(document.documentElement).getPropertyValue("--font-pdf").trim();

// 原件、选区、页边注记和图片摘录共用一份页面坐标。页面缩放只改变像素密度。
function pageText(section) {
  if (section.pdf || section.paragraphs[0] === section.title) {
    return section.paragraphs;
  }
  return [section.title, ...section.paragraphs];
}

// 内置讲义只有段落。固定纸面、字号和断行，避免重开笔记时依赖当前视口或当前章节。
function handout(texts) {
  const width = 660;
  const measure = document.createElement("canvas").getContext("2d");
  let y = 42;
  const boxes = texts.map((text, index) => {
    const size = index ? 17 : 24;
    const lines = [];
    let line = "";
    measure.font = `${size}px ${pdfFont}`;
    for (const char of text) {
      if (line && measure.measureText(line + char).width > width - 88) {
        lines.push(line);
        line = "";
      }
      line += char;
    }
    lines.push(line);
    const box = { x: 44, y, size, lines, leading: 1.65 };
    y += lines.length * size * box.leading + 18;
    return box;
  });
  return { width, height: Math.max(338, y + 44), boxes };
}

function rowsFor(texts, boxes) {
  const context = document.createElement("canvas").getContext("2d");
  return boxes.flatMap((box, i) => {
    const { x, y, width, size, lines, leading = 1 } = box;
    context.font = `${size}px ${pdfFont}`;
    return (lines ?? [texts[i]]).map((text, n) => {
      const metrics = context.measureText(text);
      const ascent = metrics.fontBoundingBoxAscent;
      const baseline = (size * ascent) / (ascent + metrics.fontBoundingBoxDescent);
      const top = box.baseline !== undefined ? box.baseline - baseline : y + n * size * leading;
      return {
        x,
        y: top,
        size,
        text,
        baseline,
        hidden: box.hidden,
        inks: box.inks,
        glyphs: box.glyphs,
        paragraph: i,
        stretch: width && metrics.width ? width / metrics.width : 1,
      };
    });
  });
}

async function layout(section, signal) {
  const texts = pageText(section);
  const sheet =
    section.illustration === "routing"
      ? await routingSheet(section)
      : (section.pdf ?? handout(texts));
  const rows = rowsFor(texts, sheet.boxes);
  const blob = section.image && (await mediaBlob(section, section.image));
  signal.throwIfAborted();
  return { ...sheet, rows, blob };
}

function paintRow(context, row) {
  if (row.hidden) {
    return;
  }
  context.save();
  context.translate(row.x, row.y + row.baseline);
  context.scale(row.stretch, 1);
  context.font = `${row.size}px ${pdfFont}`;
  if (row.inks) {
    let pen = 0;
    for (const [i, [start, color]] of row.inks.entries()) {
      const part = row.text.slice(start, row.inks[i + 1]?.[0]);
      context.fillStyle = color;
      context.fillText(part, pen, 0);
      pen += context.measureText(part).width;
    }
  } else {
    context.fillText(row.text, 0, 0);
  }
  context.restore();
}

function paint(canvas, sheet, scale, area) {
  if (sheet.paint) {
    sheet.paint(canvas, scale, area);
    return;
  }
  const { width, height, bitmap, rows } = sheet;
  const w = area ? (width * (area.right - area.left)) / 10000 : width;
  const h = area ? (height * (area.bottom - area.top)) / 10000 : height;
  const density = area
    ? Math.min(2, 800 / Math.max(w, h))
    : Math.min(scale * window.devicePixelRatio, 4096 / Math.max(w, h));
  canvas.width = Math.max(1, Math.ceil(w * density));
  canvas.height = Math.max(1, Math.ceil(h * density));
  const ctx = canvas.getContext("2d");
  const style = getComputedStyle(document.documentElement);
  ctx.fillStyle = style.getPropertyValue("--color-bg-paper");
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(density, density);
  if (area) {
    ctx.translate((-width * area.left) / 10000, (-height * area.top) / 10000);
  }
  if (bitmap) {
    ctx.drawImage(bitmap, 0, 0, width, height);
  }
  ctx.fillStyle = style.getPropertyValue("--color-fg-paper");
  for (const row of rows) {
    paintRow(ctx, row);
  }
}

function selectedText(sheet, area, positions) {
  const left = (area.left * sheet.width) / 10000;
  const right = (area.right * sheet.width) / 10000;
  const top = (area.top * sheet.height) / 10000;
  const bottom = (area.bottom * sheet.height) / 10000;
  const measure = document.createElement("canvas").getContext("2d");
  const result = [];
  for (const row of sheet.rows) {
    if (row.y + row.size * 0.75 <= top || row.y + row.size * 0.25 >= bottom) {
      continue;
    }
    measure.font = `${row.size}px ${pdfFont}`;
    let cursor = 0;
    let text = "";
    for (const [i, char] of [...row.text].entries()) {
      const x = row.glyphs?.[i]?.[1] ?? cursor;
      cursor = row.glyphs?.[i + 1]?.[1] ?? x + measure.measureText(char).width * row.stretch;
      const center = row.x + (x + cursor) / 2;
      if (center >= left && center <= right) {
        text += char;
      }
    }
    if (text.trim()) {
      result[row.paragraph] = (result[row.paragraph] ?? "") + text;
      positions?.push({
        text,
        top: (row.y - top) / (bottom - top),
        bottom: (row.y + row.size - top) / (bottom - top),
        left: (row.x - left) / (right - left),
        right: (row.x + cursor - left) / (right - left),
        hidden: row.hidden,
      });
    }
  }
  return result.filter(Boolean).join("\n");
}

const MAX_CACHED_SHEETS = 8;
const sheetCache = new Map();
const sheetRefs = new WeakMap();
const inflight = new WeakMap();

function disposeBitmap(sheet) {
  if (sheet && !sheetRefs.get(sheet) && !sheetCache.has(sheet.section)) {
    sheet.bitmap?.close();
  }
}

function retainSheet(sheet) {
  if (sheet) {
    sheetRefs.set(sheet, (sheetRefs.get(sheet) ?? 0) + 1);
  }
  return sheet;
}

function releaseSheet(sheet) {
  if (!sheet) {
    return;
  }
  const next = (sheetRefs.get(sheet) ?? 1) - 1;
  sheetRefs.set(sheet, Math.max(0, next));
  if (next <= 0) {
    disposeBitmap(sheet);
  }
}

function cacheSheet(section, sheet) {
  sheet.section = section;
  if (sheetCache.has(section)) {
    sheetCache.delete(section);
  }
  sheetCache.set(section, sheet);
  while (sheetCache.size > MAX_CACHED_SHEETS) {
    const [oldestSection, oldestSheet] = sheetCache.entries().next().value;
    sheetCache.delete(oldestSection);
    disposeBitmap(oldestSheet);
  }
  return sheet;
}

function cachedSheet(section) {
  const cached = sheetCache.get(section);
  if (cached) {
    sheetCache.delete(section);
    sheetCache.set(section, cached);
    return retainSheet(cached);
  }
  if (section.image) {
    return null;
  }
  const base =
    section.illustration === "routing"
      ? routingSheetSync(section)
      : (section.pdf ?? handout(pageText(section)));
  if (!base) {
    return null;
  }
  const sheet = { ...base, rows: rowsFor(pageText(section), base.boxes), blob: null };
  return retainSheet(cacheSheet(section, sheet));
}

async function acquireSheet(section, signal) {
  const sync = cachedSheet(section);
  if (sync) {
    signal?.throwIfAborted();
    return sync;
  }
  let promise = inflight.get(section);
  if (!promise) {
    promise = (async () => {
      const dummy = new AbortController();
      const sheet = await layout(section, dummy.signal);
      if (sheet.blob) {
        sheet.bitmap = await createImageBitmap(sheet.blob);
      }
      return cacheSheet(section, sheet);
    })().finally(() => {
      inflight.delete(section);
    });
    inflight.set(section, promise);
  }
  const sheet = await promise;
  retainSheet(sheet);
  try {
    signal?.throwIfAborted();
    return sheet;
  } catch (error) {
    releaseSheet(sheet);
    throw error;
  }
}

export function preloadPdfPage(section) {
  if (!section || sheetCache.has(section) || inflight.has(section)) {
    return;
  }
  const sync = cachedSheet(section);
  if (sync) {
    releaseSheet(sync);
    return;
  }
  void acquireSheet(section)
    .then(releaseSheet)
    .catch(() => {});
}

// 摘录仅记录纸面坐标。批注快照随本窗口里的选区对象释放，不写入资料库。
const clipInk = new WeakMap();

export function createClipArea(area, snapshot) {
  const clip = { ...area };
  if (snapshot) {
    clipInk.set(clip, snapshot);
  }
  return clip;
}

export async function drawClip(canvas, section, area, signal, positions) {
  const sheet = await acquireSheet(section, signal);
  try {
    signal.throwIfAborted();
    paint(canvas, sheet, 1, area);
    clipInk.get(area)?.(canvas, area);
    return selectedText(sheet, area, positions);
  } finally {
    releaseSheet(sheet);
  }
}

// br 不计入 textContent，保留原笔记与跨行选区的 UTF-16 偏移。
function wrapText(node, lines) {
  if (!lines || lines.length < 2 || node.querySelector("br")) {
    return;
  }
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  let current = walker.nextNode();
  for (const line of lines.slice(0, -1)) {
    let offset = line.length;
    while (current && current.length < offset) {
      offset -= current.length;
      current = walker.nextNode();
    }
    if (!current) {
      break;
    }
    const tail = current.splitText(offset);
    tail.before(document.createElement("br"));
    walker.currentNode = tail;
    current = tail;
  }
}

function positionText(surface, sheet) {
  let index = 0;
  return [...surface.querySelectorAll("p")].map((node, i) => {
    const { lines, leading = 1 } = sheet.boxes[i];
    const { x, y, size, stretch } = sheet.rows[index];
    wrapText(node, lines);
    node.style.setProperty("--_x", `${x}px`);
    node.style.setProperty("--_y", `${y - (size * (leading - 1)) / 2}px`);
    node.style.setProperty("--_size", `${size}px`);
    node.style.setProperty("--_stretch", stretch);
    node.style.setProperty("--_leading", leading);
    index += lines?.length ?? 1;
    return sheet.rows[index - 1].y + size / 2;
  });
}

class PdfPage extends HTMLElement {
  #pending;
  #observer;
  #sheet;
  #layout;
  #margin;
  #statusTimer;
  #paintedWidth = 0;

  set margin(render) {
    this.#margin = render;
    this.toggleAttribute("data-margin", Boolean(render));
    if (!render) {
      for (const button of this.querySelectorAll(".pdf-note-anchor")) {
        button.remove();
      }
    } else if (this.#layout) {
      const { scale, height, midlines } = this.#layout;
      render(this, scale, height, midlines);
    }
  }

  #mountSheet(sheet, host, surface, status, signal) {
    this.#sheet = sheet;
    window.clearTimeout(this.#statusTimer);
    this.#statusTimer = null;
    host.style.setProperty("--_page-ratio", sheet.width / sheet.height);
    surface.style.setProperty("--_width", `${sheet.width}px`);
    surface.style.setProperty("--_height", `${sheet.height}px`);
    const midlines = positionText(surface, sheet);
    const canvas = surface.querySelector("canvas");
    const render = (width) => {
      if (!width || signal.aborted || Math.abs(width - this.#paintedWidth) < 0.5) {
        return;
      }
      this.#paintedWidth = width;
      const scale = width / sheet.width;
      surface.style.setProperty("--_scale", scale);
      paint(canvas, sheet, scale);
      status.hidden = true;
      this.#layout = { scale, height: sheet.height, midlines };
      this.#margin?.(this, scale, sheet.height, midlines);
    };
    const initialWidth = host.clientWidth || host.getBoundingClientRect().width;
    if (initialWidth) {
      render(initialWidth);
    }
    this.#observer = new ResizeObserver(([entry]) => {
      render(entry.contentRect.width);
    });
    this.#observer.observe(host);
  }

  connectedCallback() {
    this.#pending = new AbortController();
    const { signal } = this.#pending;
    const status = this.querySelector(".pdf-page-status");
    setFeedbackRole(status);
    status.textContent = "正在读取原页…";
    const surface = this.querySelector(".reading-page-image");
    const host = this.closest("article");
    // 解码前即占好原页位置，避免慢速读图时继承上一页尺寸。
    const dimensions = this.section.pdf ?? handout(pageText(this.section));
    host.style.setProperty("--_page-ratio", dimensions.width / dimensions.height);
    status.hidden = true;
    const ready = cachedSheet(this.section);
    if (ready) {
      this.#mountSheet(ready, host, surface, status, signal);
      return;
    }
    this.#statusTimer = window.setTimeout(() => {
      if (!signal.aborted && !this.#sheet) {
        status.hidden = false;
      }
    }, 180);
    acquireSheet(this.section, signal)
      .then((sheet) => {
        if (signal.aborted) {
          releaseSheet(sheet);
          return;
        }
        this.#mountSheet(sheet, host, surface, status, signal);
      })
      .catch(() => {
        if (!signal.aborted) {
          window.clearTimeout(this.#statusTimer);
          this.#statusTimer = null;
          setFeedbackRole(status, "alert");
          status.textContent = "无法读取这一页，请检查教材原件后重新导入。";
          status.hidden = false;
        }
      });
  }

  disconnectedCallback() {
    window.clearTimeout(this.#statusTimer);
    this.#statusTimer = null;
    this.#pending?.abort();
    this.#observer?.disconnect();
    releaseSheet(this.#sheet);
    this.#sheet = this.#layout = null;
    this.#paintedWidth = 0;
  }
}

customElements.define("pl-pdf-page", PdfPage);

export function createPdfPage(section, paragraphs, margin, number) {
  const page = document.createElement("pl-pdf-page");
  page.section = section;
  page.setAttribute("role", "figure");
  page.setAttribute("aria-label", `PDF 原版第 ${number} 页`);
  const surface = document.createElement("div");
  surface.className = "reading-page-image";
  const picture = document.createElement("canvas");
  picture.setAttribute("aria-hidden", "true");
  surface.append(picture, ...paragraphs);
  const clip = document.createElement("div");
  clip.className = "pdf-page-clip";
  const status = document.createElement("span");
  status.className = "pdf-page-status";
  clip.append(surface, status);
  page.append(clip);
  page.margin = margin;
  return page;
}
