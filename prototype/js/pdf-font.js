import { byteString, check, PdfReader } from "./pdf-syntax.js";

const unicode = new TextDecoder("utf-16be");
const winAnsi = new TextDecoder("windows-1252");

export function pdfString(bytes) {
  if (!(bytes instanceof Uint8Array)) {
    return "";
  }
  if (bytes[0] === 254 && bytes[1] === 255) {
    return unicode.decode(bytes);
  }
  if (bytes[0] === 255 && bytes[1] === 254) {
    return new TextDecoder("utf-16le").decode(bytes);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return winAnsi.decode(bytes);
  }
}

function valueOfBytes(bytes) {
  check(bytes instanceof Uint8Array && bytes.length > 0 && bytes.length <= 4);
  return bytes.reduce((value, byte) => value * 256 + byte, 0);
}

function addRange(map, from, to, target) {
  const first = valueOfBytes(from);
  const last = valueOfBytes(to);
  check(first <= last && last - first <= 65535 && map.size + last - first < 262144);
  for (let code = first; code <= last; code++) {
    const bytes = Array.isArray(target) ? target[code - first] : target;
    check(bytes instanceof Uint8Array && bytes.length <= 256);
    map.set(code, unicode.decode(bytes));
    if (!Array.isArray(target)) {
      for (let i = bytes.length - 1; i >= 0 && ++bytes[i] === 0; i--) {
        // bfrange 目标是大端 UTF-16 字节串，保留前导零和代理对。
      }
    }
  }
}

function unicodeMap(data) {
  const text = byteString(data);
  const map = new Map();
  let stride = 1;
  for (const match of text.matchAll(/beginbf(char|range)\b([\s\S]*?)endbf\1/g)) {
    const reader = new PdfReader(match[2]);
    while (reader.skip()) {
      const from = reader.read();
      const to = match[1] === "char" ? from : reader.read();
      stride = Math.max(from.length, stride);
      addRange(map, from, to, reader.read());
    }
  }
  return { stride, map };
}

function fontWidths(font, resolve) {
  const widths = new Map();
  const plain = resolve(font.Widths) ?? [];
  plain.forEach((width, index) => {
    widths.set((font.FirstChar ?? 0) + index, width);
  });
  const composite = resolve(font.W) ?? [];
  for (let i = 0; i < composite.length; ) {
    const first = composite[i++];
    const values = resolve(composite[i++]);
    check(Number.isInteger(first) && first >= 0 && first <= 65535);
    if (Array.isArray(values)) {
      values.forEach((value, index) => {
        widths.set(first + index, value);
      });
    } else {
      check(Number.isInteger(values) && values >= first && values <= 65535);
      const width = composite[i++];
      for (let code = first; code <= values; code++) {
        widths.set(code, width);
      }
    }
  }
  return widths;
}

function encodingFor(font) {
  const encoding = typeof font.Encoding === "string" ? font.Encoding : font.Encoding?.BaseEncoding;
  if (/^\/(GB|GBK|GBpc)/.test(encoding)) {
    return new TextDecoder("gb18030");
  }
  if (/^\/(ETen|B5)/.test(encoding)) {
    return new TextDecoder("big5");
  }
  if (font.Subtype === "/Type0") {
    return unicode;
  }
  return encoding === "/MacRomanEncoding" ? new TextDecoder("macintosh") : winAnsi;
}

async function loadFont({ decode, resolve }, font) {
  const cid = resolve(resolve(font.DescendantFonts)?.[0]);
  const widths = fontWidths(cid ?? font, resolve);
  const { stride, map } = font.ToUnicode
    ? unicodeMap(await decode(font.ToUnicode))
    : { stride: cid ? 2 : 1, map: new Map() };
  const decoder = encodingFor(font);
  const fallbackWidth = cid ? (cid.DW ?? 1000) : undefined;
  const metrics = new OffscreenCanvas(1, 1).getContext("2d");
  metrics.font = "100px sans-serif";

  return (bytes) => {
    check(bytes instanceof Uint8Array);
    let text = "";
    let width = 0;
    for (let i = 0; i < bytes.length; i += stride) {
      const part = bytes.subarray(i, i + stride);
      const code = valueOfBytes(part);
      const letter = map.get(code) ?? decoder.decode(part);
      text += letter;
      width += widths.get(code) ?? fallbackWidth ?? metrics.measureText(letter).width * 10;
    }
    if (!map.size) {
      text = decoder.decode(bytes);
    }
    return { text, width: width / 1000, count: bytes.length / stride };
  };
}

export function fontReader(document) {
  const cache = new WeakMap();
  return (resources, key) => {
    const font = document.resolve(document.resolve(resources.Font)?.[key.slice(1)]);
    check(font);
    if (!cache.has(font)) {
      cache.set(font, loadFont(document, font));
    }
    return cache.get(font);
  };
}
