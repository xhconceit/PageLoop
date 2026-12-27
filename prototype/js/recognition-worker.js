// 按类间方差取二值化阈值，兼容反色的印刷文字。明暗差异太小时不尝试猜测。
function binarize(bitmap) {
  const { width, height } = bitmap;
  const ctx = new OffscreenCanvas(width, height).getContext("2d");
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const { data } = ctx.getImageData(0, 0, width, height);
  const pixels = new Uint8Array(width * height);
  const histogram = new Uint32Array(256);
  let total = 0;
  for (let i = 0; i < pixels.length; i++) {
    const k = i * 4;
    const gray = (data[k] * 77 + data[k + 1] * 150 + data[k + 2] * 29) >> 8;
    pixels[i] = gray;
    histogram[gray]++;
    total += gray;
  }
  let count = 0;
  let sum = 0;
  let best = 0;
  let threshold = 0;
  let inverted = false;
  for (let gray = 0; gray < 255; gray++) {
    count += histogram[gray];
    sum += gray * histogram[gray];
    const light = pixels.length - count;
    if (!(count && light)) {
      continue;
    }
    const contrast = (total - sum) / light - sum / count;
    const score = count * light * contrast * contrast;
    if (contrast > 32 && score > best) {
      best = score;
      threshold = gray;
      inverted = count > light;
    }
  }
  for (let i = 0; i < pixels.length; i++) {
    pixels[i] = Number(best > 0 && pixels[i] <= threshold !== inverted);
  }
  return { width, height, pixels };
}

function runs(counts, gap = 0) {
  const spans = [];
  for (let i = 0; i < counts.length; i++) {
    if (!counts[i]) {
      continue;
    }
    const last = spans.at(-1);
    if (last && i - last.end <= gap) {
      last.end = i + 1;
    } else {
      spans.push({ start: i, end: i + 1 });
    }
  }
  return spans;
}

function lines({ width, height, pixels }) {
  const rows = new Uint32Array(height);
  for (let i = 0; i < pixels.length; i++) {
    rows[Math.floor(i / width)] += pixels[i];
  }
  return runs(rows, 2)
    .filter((row) => row.end - row.start >= 7)
    .map((row) => {
      const columns = new Uint32Array(width);
      for (let k = row.start * width; k < row.end * width; k++) {
        columns[k % width] += pixels[k];
      }
      return { row, columns: runs(columns) };
    });
}

// 按墨迹包围框切出单字，归一化为相同的栅格，保留宽高比作为独立的匹配条件。
const side = 16;
function glyph({ width, pixels }, top, bottom, left, right) {
  let x0 = right,
    x1 = left,
    y0 = bottom,
    y1 = top;
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      if (pixels[y * width + x]) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x + 1);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y + 1);
      }
    }
  }
  if (x1 <= x0) {
    return null;
  }
  const w = x1 - x0,
    h = y1 - y0;
  const vector = new Float32Array(side * side);
  for (let y = 0; y < side * 3; y++) {
    const offset = (y0 + Math.floor(((y + 0.5) * h) / (side * 3))) * width + x0;
    for (let x = 0; x < side * 3; x++) {
      const value = pixels[offset + Math.floor(((x + 0.5) * w) / (side * 3))];
      vector[Math.floor(y / 3) * side + Math.floor(x / 3)] += value;
    }
  }
  const norm = Math.sqrt(vector.reduce((a, v) => a + v * v, 0));
  for (let i = 0; i < vector.length; i++) {
    vector[i] /= norm;
  }
  return { vector, ratio: w / h, height: h, top: y0 };
}

// 将本机可用的字体批量绘制到离屏画布中，每块只回读一次像素。
function lettering(chars, fonts) {
  const tile = 64,
    count = 16,
    width = tile * count;
  const ctx = new OffscreenCanvas(width, width).getContext("2d", { willReadFrequently: true });
  const templates = [];
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  for (const font of fonts) {
    ctx.font = font;
    for (let i = 0; i < chars.length; i += count * count) {
      ctx.clearRect(0, 0, width, width);
      const cells = [...chars.slice(i, i + count * count)].map((char, index) => {
        const x = (index % count) * tile;
        const y = Math.floor(index / count) * tile;
        ctx.fillText(char, x + tile / 2, y + tile / 2);
        return { char, x, y };
      });
      const { data } = ctx.getImageData(0, 0, width, width);
      const pixels = new Uint8Array(width * width);
      for (let k = 0; k < pixels.length; k++) {
        pixels[k] = Number(data[k * 4 + 3] >= 128);
      }
      for (const { char, x, y } of cells) {
        const sample = glyph({ width, pixels }, y, y + tile, x, x + tile);
        if (sample) {
          templates.push({ ...sample, char });
        }
      }
    }
  }
  return templates;
}

const latin = lettering(
  Array.from({ length: 94 }, (_, i) => String.fromCharCode(i + 33)).join(""),
  ["44px sans-serif", "bold 44px sans-serif", "44px serif", "bold 44px serif", "44px monospace"],
);

// 仅在遇到接近方形、拉丁字母匹配度低的字形时建立 GB2312 汉字表。
let chinese;
function hanTemplates() {
  const codes = [];
  for (let high = 0xb0; high <= 0xf7; high++) {
    for (let low = 0xa1; low <= 0xfe; low++) {
      codes.push(high, low);
    }
  }
  const characters = new TextDecoder("gb18030")
    .decode(new Uint8Array(codes))
    .replace(/[^\p{Script=Han}]/gu, "");
  return lettering(characters, ['48px "PingFang SC", sans-serif', '48px "Songti SC", serif']);
}

function match(sample, templates, best = { char: "", score: 0 }) {
  for (const template of templates) {
    const distance = Math.abs(Math.log(template.ratio / sample.ratio));
    if (distance > 0.36) {
      continue;
    }
    let score = 0;
    for (let i = 0; i < side * side; i++) {
      score += template.vector[i] * sample.vector[i];
    }
    score -= distance * 0.25;
    if (score > best.score) {
      best = { char: template.char, score };
    }
  }
  return best;
}

function readGlyph(image, row, left, right, joined) {
  const sample = glyph(image, row.start, row.end, left, right);
  const h = row.end - row.start;
  let best = joined ? { char: "", score: 0 } : match(sample, latin);
  if (
    sample.height >= h * 0.55 &&
    sample.ratio > 0.59 &&
    sample.ratio < 1.29 &&
    best.score < 0.88
  ) {
    chinese ??= hanTemplates();
    best = match(sample, chinese, best);
  }
  return { ...best, left, right, sample };
}

// 切开字距过紧而相接的两个字母。切缝两边都能独立匹配才保留结果。
function splitPair(image, row, letter) {
  const { left, right, score } = letter;
  if (score >= 0.79 || letter.sample.ratio < 0.95) {
    return [letter];
  }
  const seams = [];
  const inset = Math.ceil((right - left) * 0.2);
  for (let x = left + inset; x < right - inset; x++) {
    let ink = 0;
    for (let y = row.start; y < row.end; y++) {
      ink += image.pixels[y * image.width + x];
    }
    seams.push({ x, ink });
  }
  for (const { x } of seams.sort((a, b) => a.ink - b.ink).slice(0, 6)) {
    const pair = [
      [left, x],
      [x, right],
    ].map(([start, end]) => {
      const sample = glyph(image, row.start, row.end, start, end);
      return { ...match(sample, latin), left: start, right: end, sample };
    });
    if (pair.every((item) => item.score > 0.86)) {
      return pair;
    }
  }
  return [letter];
}

// 汉字偏旁可能被空列分隔，比较相邻两三个片段合并后的笔画相似度。
function readLetters(image, { row, columns }) {
  const h = row.end - row.start;
  const letters = [];
  for (let i = 0; i < columns.length; i++) {
    const { start, end } = columns[i];
    if (end - start > h * 2.5) {
      continue;
    }
    let chosen = readGlyph(image, row, start, end, false);
    let last = i;
    for (let k = i + 1; k < Math.min(i + 3, columns.length) && chosen.score < 0.87; k++) {
      const right = columns[k].end;
      if (right - start > h * 1.24 || columns[k].start - columns[k - 1].end > h * 0.2) {
        break;
      }
      const merged = readGlyph(image, row, start, right, true);
      if (merged.score > chosen.score) {
        chosen = merged;
        last = k;
      }
    }
    letters.push(...splitPair(image, row, chosen));
    i = last;
  }
  return letters;
}

function contextualChar(letter, h, hasHan, capHeight) {
  const { char, sample, score } = letter;
  if (hasHan && sample.height < h * 0.4) {
    if (sample.ratio > 4) {
      return "一";
    }
    if (/[oO0]/.test(char)) {
      return "。";
    }
    if (char === ",") {
      return "，";
    }
  }
  if (capHeight && /[acemnorsuvwxz]/.test(char) && sample.height >= capHeight * 0.9) {
    const upper = char.toUpperCase();
    const candidate = match(
      sample,
      latin.filter((t) => t.char === upper),
    );
    if (candidate.score > score - 0.05) {
      return upper;
    }
  }
  return char;
}

function readLine(image, line) {
  const h = line.row.end - line.row.start;
  const letters = readLetters(image, line);
  const hasHan = letters.some(
    (letter) => /\p{Script=Han}/u.test(letter.char) && letter.score >= 0.8,
  );
  const capitals = letters.filter((letter) => /[A-Z]/.test(letter.char) && letter.score > 0.89);
  const capHeight =
    capitals.length >= 2 && Math.max(...capitals.map((letter) => letter.sample.height));
  let text = "";
  let good = 0;
  for (const [index, letter] of letters.entries()) {
    const gap = index ? letter.left - letters[index - 1].right : 0;
    if (letter.score < 0.78 || (gap > h * 3 && letter.sample.height < h * 0.4)) {
      continue;
    }
    if (gap > h * 0.33 && !/[，。]$/.test(text)) {
      text += " ";
    }
    text += contextualChar(letter, h, hasHan, capHeight);
    good += letter.score;
  }
  return good / letters.length >= 0.78 && /[\p{L}\d]/u.test(text) ? text.trim() : "";
}

self.onmessage = ({ data }) => {
  const image = binarize(data);
  const results = [];
  for (const line of lines(image)) {
    const text = readLine(image, line);
    if (text) {
      results.push({
        text,
        top: line.row.start / image.height,
        bottom: line.row.end / image.height,
        left: line.columns[0].start / image.width,
        right: line.columns.at(-1).end / image.width,
      });
    }
  }
  self.postMessage(results);
};
