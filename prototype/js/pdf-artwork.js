import { check } from "./pdf-syntax.js";

const imageFields = new Map(
  Object.entries({
    W: "Width",
    H: "Height",
    CS: "ColorSpace",
    F: "Filter",
    BPC: "BitsPerComponent",
    IM: "ImageMask",
    DP: "DecodeParms",
    D: "Decode",
  }),
);

// 小图可直接嵌入页面指令流，不一定有单独的 XObject。
export function inlineImage(reader, bytes) {
  const image = { __proto__: null, Subtype: "/Image" };
  let key = reader.read();
  while (typeof key === "string" && key.startsWith("/")) {
    const name = key.slice(1);
    image[imageFields.get(name) ?? name] = reader.read();
    key = reader.read();
  }
  check(key === "ID");
  const start = reader.pos + (reader.text.startsWith("\r\n", reader.pos) ? 2 : 1);
  const end = /(?:\r\n|[\t\n\r ])EI(?=\s|$)/g;
  end.lastIndex = start;
  const match = end.exec(reader.text);
  check(match);
  reader.pos = end.lastIndex;
  image.data = bytes.subarray(start, match.index);
  return image;
}

function rgb(values) {
  const [a, b, c, d] = values;
  const channels = values.length === 1 ? [a, a, a] : [a, b, c];
  const bytes = channels.map((v) => Math.round((d == null ? v : (1 - v) * (1 - d)) * 255));
  return `rgb(${bytes.join(" ")})`;
}

async function pixels(document, image, data) {
  const { Width, Height, BitsPerComponent: bits = 1 } = image;
  const space = document.resolve(image.ColorSpace);
  const count = ["/DeviceGray", "/G"].includes(space) || image.ImageMask ? 1 : 3;
  const mask = image.SMask ? await document.decode(image.SMask) : null;
  const indexed = Array.isArray(space) && ["/Indexed", "/I"].includes(space[0]);
  const lookup = indexed ? document.resolve(space[3]) : null;
  const palette = lookup?.data ? await document.decode(lookup) : lookup;
  const channels = indexed ? 1 : count;
  return decodePixels(
    { Width, Height, bits, channels, palette, mask, invert: image.Decode?.[0] === 1 },
    data,
  );
}

function decodePixels({ Width, Height, bits, channels, palette, mask, invert }, data) {
  const row = Math.ceil((Width * channels * bits) / 8);
  check([1, 2, 4, 8].includes(bits) && data.length === row * Height);
  const buffer = new ImageData(Width, Height);
  const max = 2 ** bits - 1;
  for (let i = 0; i < Width * Height; i++) {
    const base = Math.floor(i / Width) * row * 8 + (i % Width) * channels * bits;
    for (let j = 0; j < 3; j++) {
      const bit = base + (j % channels) * bits;
      const value = (data[bit >> 3] >> (8 - bits - (bit % 8))) & max;
      const channel = palette ? palette[value * 3 + j] : (value * 255) / max;
      buffer.data[4 * i + j] = invert ? 255 - channel : channel;
    }
    buffer.data[4 * i + 3] = mask?.[i] ?? 255;
  }
  return createImageBitmap(buffer);
}

async function readImage(document, image) {
  check(image.Width > 0 && image.Height > 0 && image.Width * image.Height <= 32000000);
  const data = await document.decode(image);
  if (["/DCTDecode", "/DCT"].includes([image.Filter].flat().at(-1))) {
    const jpeg = new Blob([data], { type: "image/jpeg" });
    return { bitmap: await createImageBitmap(jpeg), jpeg };
  }
  return { bitmap: await pixels(document, image, data) };
}

function wholePage({ a, b, c, d, e, f }, width, height) {
  return [a - width, b, c, d - height, e, f].every((v) => Math.abs(v) < 0.001);
}

function paintPath(context, op) {
  if (["b", "b*", "s"].includes(op)) {
    context.closePath();
  }
  if (/[fFbB]/.test(op)) {
    context.fill(op.endsWith("*") ? "evenodd" : "nonzero");
  }
  if (/[sSbB]/.test(op)) {
    context.stroke();
  }
  context.beginPath();
}

function configure(context, op, values) {
  switch (op) {
    case "rg":
    case "k":
    case "g":
      context.fillStyle = rgb(values);
      break;
    case "RG":
    case "K":
    case "G":
      context.strokeStyle = rgb(values);
      break;
    case "w":
      context.lineWidth = values[0];
      break;
    case "j":
      context.lineJoin = ["miter", "round", "bevel"][values[0]];
      break;
    case "J":
      context.lineCap = ["butt", "round", "square"][values[0]];
      break;
    case "d":
      context.setLineDash(values[0]);
      context.lineDashOffset = values[1];
      break;
    case "W":
    case "W*":
      context.clip(op === "W*" ? "evenodd" : "nonzero");
      break;
  }
}

// 文字留给阅读器的可选中文字层。只把原件图元和图片按相同坐标合成背景，跨页不保留画布。
export function artwork(document, width, height, matrix) {
  const scale = Math.min(2, 2400 / Math.max(width, height));
  const canvas = new OffscreenCanvas(Math.ceil(width * scale), Math.ceil(height * scale));
  const context = canvas.getContext("2d");
  context.scale(scale, scale);
  context.transform(...matrix);
  let painted = false;
  let original = null;
  const path = {
    m: "moveTo",
    l: "lineTo",
    c: "bezierCurveTo",
    re: "rect",
    h: "closePath",
    n: "beginPath",
  };
  function apply(op, values) {
    if (Object.hasOwn(path, op)) {
      context[path[op]](...values);
    } else if (/^(?:s|S|f|F|[fbB]\*?)$/.test(op)) {
      paintPath(context, op);
      original = null;
      painted = true;
    } else {
      configure(context, op, values);
    }
  }
  async function draw(image) {
    const { bitmap, jpeg } = await readImage(document, image);
    context.save();
    try {
      // PDF 以图片左下角为原点，像素本身仍按从上到下的顺序存放。
      context.transform(1, 0, 0, -1, 0, 1);
      // 纯扫描件直接保存原 JPEG，避免重复压缩、降低清晰度或放大备份体积。
      original = !painted && jpeg && wholePage(transform(), width, height) ? jpeg : null;
      context.drawImage(bitmap, 0, 0, 1, 1);
      painted = true;
    } finally {
      bitmap.close();
      context.restore();
    }
  }
  function transform() {
    const { a, b, c, d, e, f } = context.getTransform();
    return new DOMMatrix([a, b, c, d, e, f].map((v) => v / scale));
  }
  return {
    context,
    apply,
    draw,
    transform,
    finish: () => original ?? (painted ? canvas.convertToBlob() : null),
  };
}
