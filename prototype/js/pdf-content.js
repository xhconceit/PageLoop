import { artwork, inlineImage } from "./pdf-artwork.js";
import { pdfString } from "./pdf-font.js";
import { byteString, check, PdfReader } from "./pdf-syntax.js";
import { sequential } from "./sequence.js";

function pageBounds(page) {
  const [left, bottom, right, top] = page.CropBox ?? page.MediaBox;
  const w = right - left;
  const h = top - bottom;
  check(w > 0 && h > 0 && Number.isFinite(w + h));
  switch (((page.Rotate % 360) + 360) % 360) {
    case 90:
      return { width: h, height: w, matrix: [0, 1, 1, 0, -bottom, -left] };
    case 180:
      return { width: w, height: h, matrix: [-1, 0, 0, 1, right, -bottom] };
    case 270:
      return { width: h, height: w, matrix: [0, -1, -1, 0, top, right] };
    default:
      return { width: w, height: h, matrix: [1, 0, 0, -1, -left, top] };
  }
}

// 打印生成的页面可能为每个汉字分别设置字体并输出一条 Tj。按基线、字距合并为可选中的行。
function appendText(lines, matrix, style, width, text, ink) {
  const size = Math.abs(style.size) * Math.hypot(matrix.c, matrix.d);
  const x = matrix.e;
  const y = matrix.f;
  const advance = Math.hypot(matrix.a, matrix.b) * width;
  check(Number.isFinite(size + x + y + advance));
  if (size === 0 || !text) {
    return;
  }
  const previous = lines.at(-1);
  const gap = previous ? x - previous.end : Infinity;
  const hidden = style.mode === 3 || style.mode === 7;
  if (
    previous &&
    previous.hidden === hidden &&
    Math.abs(previous.y - y) < size * 0.25 &&
    gap > -size &&
    gap < size * 3
  ) {
    if (gap > size * 0.2 && !/\s$/.test(previous.text) && !/^\s/.test(text)) {
      previous.text += " ";
    }
    // 颜色变化不拆段，保留连续原文供搜索、标注和摘录使用。
    if (previous.inks.at(-1)[1] !== ink) {
      previous.inks.push([previous.text.length, ink]);
    }
    previous.text += text;
    previous.end = Math.max(previous.end, x + advance);
    previous.size = Math.max(size, previous.size);
  } else {
    lines.push({ x, y, size, text, end: x + advance, hidden, inks: [[0, ink]] });
  }
}

function textOperators(sheet, lines) {
  let line = new DOMMatrix();
  let offset = 0;
  let style = { size: 0, leading: 0, charSpacing: 0, wordSpacing: 0, scale: 1, rise: 0, mode: 0 };
  const stack = [];
  const spans = [];
  function move(x, y) {
    line.translateSelf(x, y);
    offset = 0;
  }
  function show(bytes) {
    const glyphs = style.font(bytes);
    const actual = spans.at(-1);
    const text = actual?.text ?? glyphs.text;
    if (actual?.text != null) {
      actual.text = "";
    }
    const spaces = glyphs.text.split(" ").length - 1;
    const advance =
      style.scale *
      (glyphs.width * style.size + style.charSpacing * glyphs.count + style.wordSpacing * spaces);
    const matrix = sheet.transform().multiply(line).translate(offset, style.rise);
    const strokeOnly = style.mode === 1 || style.mode === 5;
    const ink = strokeOnly ? sheet.context.strokeStyle : sheet.context.fillStyle;
    appendText(lines, matrix, style, advance, text, ink);
    offset += advance;
  }
  function showArray(items) {
    for (const item of items) {
      if (typeof item === "number") {
        offset -= (item * style.scale * style.size) / 1000;
      } else {
        show(item);
      }
    }
  }
  function apply(op, values) {
    const [a, b] = values;
    switch (op) {
      case "q":
        stack.push({ ...style });
        sheet.context.save();
        break;
      case "Q":
        check(stack.length);
        style = stack.pop();
        sheet.context.restore();
        break;
      case "cm":
        sheet.context.transform(...values);
        break;
      case "BT":
        line = new DOMMatrix();
        offset = 0;
        break;
      case "Tm":
        line = new DOMMatrix(values);
        offset = 0;
        break;
      case "Td":
        move(a, b);
        break;
      case "TD":
        style.leading = -b;
        move(a, b);
        break;
      case "TL":
        style.leading = a;
        break;
      case "Tc":
        style.charSpacing = a;
        break;
      case "Tw":
        style.wordSpacing = a;
        break;
      case "Tz":
        style.scale = a / 100;
        break;
      case "Ts":
        style.rise = a;
        break;
      case "Tr":
        style.mode = a;
        break;
      case "T*":
        move(0, -style.leading);
        break;
      case "Tj":
        show(a);
        break;
      case "TJ":
        showArray(a);
        break;
      case "'":
        move(0, -style.leading);
        show(a);
        break;
      case '"':
        style.wordSpacing = a;
        style.charSpacing = b;
        move(0, -style.leading);
        show(values[2]);
        break;
      case "BDC":
        spans.push({ text: b?.ActualText && pdfString(b.ActualText) });
        break;
      case "BMC":
        spans.push(null);
        break;
      case "EMC":
        spans.pop();
        break;
      default:
        sheet.apply(op, values);
    }
  }
  function setFont(font, size) {
    style.font = font;
    style.size = size;
  }
  return { apply, setFont };
}

function operations(bytes, apply) {
  const reader = new PdfReader(byteString(bytes));
  function more() {
    let args = [];
    while (reader.skip()) {
      const token = reader.read();
      if (typeof token === "string" && !token.startsWith("/")) {
        const task =
          token === "BI" ? apply(token, [inlineImage(reader, bytes)]) : apply(token, args);
        if (task) {
          return task.then(more);
        }
        args = [];
      } else {
        args.push(token);
      }
    }
    check(!args.length);
  }
  return more();
}

function pageOperator(document, sheet, font, lines) {
  const { resolve, decode, current } = document;
  const { apply, setFont } = textOperators(sheet, lines);
  const forms = new Set();
  async function draw(stream, resources) {
    check(current());
    if (stream.Subtype === "/Image") {
      return sheet.draw(stream);
    }
    check(stream.Subtype === "/Form" && forms.size < 32 && !forms.has(stream));
    forms.add(stream);
    apply("q", []);
    if (stream.Matrix) {
      apply("cm", stream.Matrix);
    }
    await run(stream, resolve(stream.Resources) ?? resources);
    apply("Q", []);
    forms.delete(stream);
  }
  async function run(stream, resources) {
    const bytes = await decode(stream);
    await operations(bytes, (op, args) => {
      if (op === "Tf") {
        return font(resources, args[0]).then((lookup) => setFont(lookup, args[1]));
      }
      if (op === "Do") {
        return draw(resolve(resolve(resources.XObject)[args[0].slice(1)]), resources);
      }
      if (op === "BI") {
        return draw(args[0], resources);
      }
      apply(op, args);
    });
  }
  return run;
}

export async function pageContent(document, page, font) {
  const { width, height, matrix } = pageBounds(page);
  const lines = [];
  const sheet = artwork(document, width, height, matrix);
  const run = pageOperator(document, sheet, font, lines);
  const parts = [document.resolve(page.Contents)].flat().filter(Boolean);
  await sequential(parts, (part) => run(part, page.Resources));
  const rows = lines.filter(({ text }) => text.trim());
  const boxes = rows.map(({ x, y, end, size, hidden, inks, text }) => ({
    x,
    y: y - size * 0.8,
    baseline: y,
    size,
    width: Math.max(0, end - x),
    ...(hidden ? { hidden: true } : {}),
    ...(inks.length === 1 && Number.parseInt(inks[0][1].slice(1), 16) === 0
      ? {}
      : { inks: trimmedInks(inks, text) }),
  }));
  const paragraphs = rows.map(({ text }) => text.trim());
  const image = await sheet.finish();
  return { pdf: { width, height, boxes }, paragraphs, ...(image ? { image } : {}) };
}

function trimmedInks(inks, text) {
  const offset = text.length - text.trimStart().length;
  const end = text.trimEnd().length;
  const first = inks.findLastIndex(([start]) => start <= offset);
  return inks
    .slice(first)
    .filter(([start]) => start < end)
    .map(([start, color]) => [Math.max(0, start - offset), color]);
}
