import JSZip from "jszip";
import { supportsStream } from "./book-archive";
import type { BookImage } from "./textbook";

const formats = new Map([
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["png", "image/png"],
  ["gif", "image/gif"],
  ["webp", "image/webp"],
  ["bmp", "image/bmp"],
  ["avif", "image/avif"],
  ["svg", "image/svg+xml"],
]);

function mediaType(path: string) {
  return formats.get(path.slice(path.lastIndexOf(".") + 1).toLowerCase());
}

// 图片仅按 ZIP 中存在的文件解析，不请求外部地址，也不把书中提供的 URL 传给浏览器。
export function imagePath(href: string | null, base: string, has: (path: string) => boolean) {
  if (!href || /^[a-z]+:|^\/\//i.test(href.trim()) || href.includes("\\")) {
    return;
  }
  try {
    const url = new URL(href, base);
    const path = decodeURIComponent(url.pathname.slice(1));
    if (url.origin === new URL(base).origin && mediaType(path) && has(path)) {
      return path;
    }
  } catch {
    return;
  }
}

export function svgImageHref(image: Element) {
  return image.getAttribute("href") ?? image.getAttributeNS("http://www.w3.org/1999/xlink", "href");
}

const svgNS = "http://www.w3.org/2000/svg";
const shapes = new Set([
  "svg",
  "g",
  "path",
  "polygon",
  "polyline",
  "rect",
  "circle",
  "ellipse",
  "line",
  "text",
  "tspan",
]);
const attributes = new Set([
  "width",
  "height",
  "viewBox",
  "preserveAspectRatio",
  "transform",
  "points",
  "d",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "fill",
  "fill-opacity",
  "fill-rule",
  "opacity",
  "stroke",
  "stroke-width",
  "stroke-linejoin",
  "stroke-linecap",
  "stroke-dasharray",
  "stroke-opacity",
  "font-size",
  "font-weight",
  "text-anchor",
  "dx",
  "dy",
]);

function copyAttributes(src: Element, dest: Element) {
  for (const attr of src.attributes) {
    if (attributes.has(attr.name) && !/url|\\/i.test(attr.value)) {
      dest.setAttribute(attr.name, attr.value);
    }
  }
}

// 只重建静态图形，原始标签、事件和外部资源都不会成为页面的一部分。
export function staticSvg(svg: Element) {
  if (svg.namespaceURI !== svgNS || svg.localName !== "svg") {
    return;
  }
  const doc = document.implementation.createDocument(svgNS, "svg");
  const copy = (src: Element, dest: Element) => {
    copyAttributes(src, dest);
    for (const child of src.childNodes) {
      if (child instanceof Element && shapes.has(child.localName)) {
        const el = doc.createElementNS(svgNS, child.localName);
        dest.appendChild(el);
        copy(child, el);
      } else if (child instanceof Text && ["text", "tspan"].includes(src.localName)) {
        dest.append(child.data);
      }
    }
  };
  copy(svg, doc.documentElement);
  if (doc.documentElement.childElementCount) {
    return new Blob([new XMLSerializer().serializeToString(doc)], { type: "image/svg+xml" });
  }
}

function readImage(zip: JSZip, path: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const entry = zip.file(path);
  const type = mediaType(path);
  const error = new Error("无法读取这张插图。");
  if (!type || !entry || !supportsStream(entry)) {
    throw error;
  }
  return new Promise<Blob>((resolve, reject) => {
    const stream = entry.internalStream("uint8array");
    const parts: Uint8Array<ArrayBuffer>[] = [];
    let bytes = 0;
    let stopped = false;
    stream
      .on("data", (chunk) => {
        bytes += chunk.byteLength;
        if (signal.aborted || bytes > 16 * 1024 * 1024) {
          stopped = true;
          stream.pause();
          reject(signal.reason ?? error);
          return;
        }
        if (!stopped) {
          parts.push(chunk.slice());
        }
      })
      .on("error", () => reject(error))
      .on("end", () => {
        if (!stopped) {
          resolve(new Blob(parts, { type }));
        }
      })
      .resume();
  });
}

export async function openImages(buffer: ArrayBuffer) {
  const zip = await JSZip.loadAsync(buffer);
  // 同一时间只展开一张可见插图，切换小节时未开始的请求可以直接取消。
  let pending = Promise.resolve();
  async function load(path: string, signal: AbortSignal) {
    const file = await readImage(zip, path, signal);
    if (file.type !== "image/svg+xml") {
      return file;
    }
    const source = await file.text();
    signal.throwIfAborted();
    if (!/<!ENTITY\s/i.test(source)) {
      const svg = new DOMParser().parseFromString(source, "image/svg+xml").documentElement;
      // 固定排版 EPUB 也会用独立 SVG 包一层封面。仅跟随一层包内位图，避免循环引用。
      const wrapper = svg.getElementsByTagNameNS("*", "image")[0];
      if (wrapper) {
        const base = new URL("https://epub.invalid/");
        base.pathname = path;
        const raster = imagePath(svgImageHref(wrapper), base.href, (name) =>
          Boolean(zip.file(name)),
        );
        if (raster && mediaType(raster) !== "image/svg+xml") {
          return readImage(zip, raster, signal);
        }
      }
      const image = staticSvg(svg);
      if (image) {
        return image;
      }
    }
    throw new Error("无法读取这张矢量图。");
  }
  return (path: string, signal: AbortSignal) => {
    const next = pending.then(() => load(path, signal));
    pending = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  };
}

// 各格式在写入字符时记录相邻图片的位置，最后统一处理首尾空白。
export class IllustratedText {
  text = "";
  images: BookImage[] = [];

  append(text: string, images: BookImage[] = []) {
    for (const image of images) {
      this.images.push({ ...image, offset: image.offset + this.text.length });
    }
    this.text += text;
  }

  image(source: BookImage["source"], alt = "") {
    this.images.push({ offset: this.text.length, source, alt, inline: true });
  }

  trim() {
    const trimmed = this.text.trim();
    const start = this.text.length - this.text.trimStart().length;
    for (const image of this.images) {
      image.offset = Math.max(0, Math.min(image.offset - start, trimmed.length));
      image.inline = trimmed.length > 0;
    }
    this.text = trimmed;
    return this;
  }
}
