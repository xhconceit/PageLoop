// 《路由选择入门》两页的原始矢量路径、文字坐标和嵌入字形子集来自仓库示例 PDF。
// 页面、翻页缓冲与摘录各按实际比例重绘，不依赖查看器、外部字体或网络服务。
const faces = ["RoutingTitle", "RoutingBody"];
let pending;

async function openPages() {
  const response = await fetch(new URL("../assets/routing-pages.json", import.meta.url));
  if (!response.ok) {
    throw new Error("教材原页不可用。");
  }
  const data = await response.json();
  const files = ["routing-title.ttf", "routing-body.ttf"];
  await Promise.all(
    files.map(async (file, index) => {
      const url = new URL(`../assets/${file}`, import.meta.url);
      const font = await new FontFace(faces[index], `url("${url}")`).load();
      document.fonts.add(font);
    }),
  );
  return data;
}

function pages() {
  pending ??= openPages().catch((error) => {
    pending = null;
    throw error;
  });
  return pending;
}

function paintPage(canvas, book, index, scale, area) {
  const { width, height, paper, ink } = book;
  const page = book.pages[index];
  const context = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
  const w = area ? (width * (area.right - area.left)) / 10000 : width;
  const h = area ? (height * (area.bottom - area.top)) / 10000 : height;
  const density = area
    ? Math.min(2, 800 / Math.max(w, h))
    : Math.min(scale * window.devicePixelRatio, 4096 / Math.max(w, h));
  canvas.width = Math.ceil(w * density);
  canvas.height = Math.ceil(h * density);
  context.fillStyle = paper;
  context.fillRect(0, 0, canvas.width, canvas.height);
  if (area) {
    context.translate(
      (-width * density * area.left) / 10000,
      (-height * density * area.top) / 10000,
    );
  }
  context.transform(density, 0, 0, -density, 0, height * density);
  context.fillStyle = ink;
  for (const [line, { glyphs, size, x, baseline }] of page.text.entries()) {
    context.save();
    context.translate(x, height - baseline);
    context.scale(1, -1);
    context.font = `${size}px ${faces[line]}, sans-serif`;
    for (const [glyph, offset] of glyphs) {
      context.fillText(String.fromCodePoint(0xe000 + glyph), offset, 0);
    }
    context.restore();
  }

  paintPaths(context, page.drawing);
}

function paintPaths(context, drawing) {
  const minimum = 1 / context.getTransform().a;
  for (const item of drawing) {
    if (item.matrix) {
      context.transform(...item.matrix);
      continue;
    }
    const path = new Path2D(item.path);
    if (item.fill) {
      context.fillStyle = item.fill;
      context.fill(path, "evenodd");
    } else {
      context.lineJoin = item.round ? "round" : "miter";
      context.lineCap = item.round ? "round" : "butt";
      context.lineWidth = Math.max(minimum, item.width);
      context.setLineDash(item.dash || []);
      context.strokeStyle = item.stroke;
      context.stroke(path);
    }
  }
}

function pageIndex(section) {
  return section.title.includes("1.2 ") ? 1 : 0;
}

export async function paintRoutingClip(canvas, section, area, signal) {
  const book = await pages();
  signal?.throwIfAborted();
  const index = pageIndex(section);
  const copy = document.createElement("canvas");
  paintPage(copy, book, index, 1, area);
  canvas.width = copy.width;
  canvas.height = copy.height;
  canvas.getContext("2d").drawImage(copy, 0, 0);
  // 只在整页使用随教材保存的本机 OCR 样本，原始误识别也保留给用户校对。
  if (!area.left && !area.top && area.right === 10000 && area.bottom === 10000) {
    return book.pages[index].ocr;
  }
  return null;
}

// 将真实正文叠在纸面上。选区以字符偏移记录，随翻页与缩放复用已有标注。
function positionText(container, runs) {
  const midlines = [];
  const measure = document.createElement("canvas").getContext("2d");
  for (const [i, line] of container.querySelectorAll("p").entries()) {
    const { x, size, glyphs, baseline } = runs[i];
    measure.font = `${size}px sans-serif`;
    const metrics = measure.measureText(line.textContent);
    const ascent = metrics.fontBoundingBoxAscent;
    const top = baseline - (size * ascent) / (ascent + metrics.fontBoundingBoxDescent);
    const width = glyphs.at(-1)[1] + size;
    midlines.push(top + size / 2);
    line.style.setProperty("--_x", `${x}px`);
    line.style.setProperty("--_y", `${top}px`);
    line.style.setProperty("--_size", `${size}px`);
    line.style.setProperty("--_stretch", width / metrics.width);
  }
  return midlines;
}

class RoutingPage extends HTMLElement {
  #observer = null;
  #layout = null;
  #margin = null;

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

  connectedCallback() {
    const surface = this.querySelector(".reading-page-image");
    const host = this.closest("article");
    const index = Number(this.dataset.page) - 1;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      if (!width) {
        return;
      }
      pages()
        .then((book) => {
          if (observer !== this.#observer) {
            return;
          }
          const scale = width / book.width;
          surface.style.setProperty("--_scale", scale);
          surface.style.setProperty("--_width", `${book.width}px`);
          surface.style.setProperty("--_height", `${book.height}px`);
          const canvas = document.createElement("canvas");
          paintPage(canvas, book, index, scale);
          canvas.setAttribute("aria-hidden", "true");
          surface.querySelector("canvas").replaceWith(canvas);
          const midlines = positionText(surface, book.pages[index].text);
          this.#layout = { scale, height: book.height, midlines };
          this.#margin?.(this, scale, book.height, midlines);
        })
        .catch(() => {
          if (observer === this.#observer) {
            const fallback = document.createElement("img");
            fallback.src = index ? "./assets/routing-2.png" : "./assets/routing-1.png";
            fallback.className = "reading-page-image";
            fallback.alt = this.getAttribute("aria-label");
            this.replaceChildren(fallback);
            observer.disconnect();
          }
        });
    });
    observer.observe(host);
    this.#observer = observer;
  }

  disconnectedCallback() {
    this.#observer?.disconnect();
    this.#observer = null;
    this.#layout = null;
  }
}

customElements.define("pl-routing-page", RoutingPage);

export function createRoutingPage(section, paragraphs, margin) {
  const page = document.createElement("pl-routing-page");
  page.dataset.page = String(pageIndex(section) + 1);
  page.setAttribute("role", "figure");
  page.setAttribute("aria-label", `PDF 原版第 ${page.dataset.page} 页`);
  const surface = document.createElement("div");
  surface.className = "reading-page-image";
  const picture = document.createElement("canvas");
  picture.setAttribute("aria-hidden", "true");
  surface.append(picture, ...paragraphs);
  const clip = document.createElement("div");
  clip.className = "pdf-page-clip";
  clip.append(surface);
  page.append(clip);
  page.margin = margin;
  return page;
}
