// 《路由选择入门》两页的原始矢量路径、文字坐标和嵌入字形子集来自仓库示例 PDF。
// 页面、翻页缓冲与摘录各按实际比例重绘，不依赖查看器、外部字体或网络服务。
const faces = ["RoutingTitle", "RoutingBody"];
let pending;
let loadedBook = null;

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
  loadedBook = data;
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
    item.path2d ??= new Path2D(item.path);
    const path = item.path2d;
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

function buildSheet(book, section) {
  const index = section.lineNumber - 1;
  const { text } = book.pages[index];
  const boxes = text.map(({ x, size, glyphs, baseline }) => ({
    x,
    y: baseline - size * 0.8,
    size,
    width: glyphs.at(-1)[1] + size,
    glyphs,
    baseline,
  }));
  return {
    width: book.width,
    height: book.height,
    boxes,
    paint: (canvas, scale, area) => paintPage(canvas, book, index, scale, area),
  };
}

export function routingSheetSync(section) {
  return loadedBook ? buildSheet(loadedBook, section) : null;
}

export async function routingSheet(section) {
  const book = loadedBook ?? (await pages());
  return buildSheet(book, section);
}
