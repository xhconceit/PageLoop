// 只读 ZIP32。先验证目录、名称、范围和局部头；按需解压，限制实际输出。
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const MiB = 1024 * 1024;
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let i = 0; i < 8; i++) {
    value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  }
  return value;
});

export function crc32(bytes) {
  let sum = 0xffffffff;
  for (const byte of bytes) {
    sum = crcTable[(sum ^ byte) & 255] ^ (sum >>> 8);
  }
  return (sum ^ 0xffffffff) >>> 0;
}

function check(valid) {
  if (!valid) {
    throw new Error("文件结构不完整或已损坏，请重新选择文件。");
  }
}

function cleanName(name) {
  const parts = name.replace(/\/$/, "").split("/");
  return !/[\\:\p{Cc}]/u.test(name) && parts.every((part) => part && part !== "." && part !== "..");
}

async function readDirectory(file, strict) {
  check(file.size >= 22 && file.size <= (strict ? 1024 : 256) * MiB);
  const start = Math.max(0, file.size - 65557);
  const tail = new DataView(await file.slice(start).arrayBuffer());
  let end = tail.byteLength - 22;
  while (
    end >= 0 &&
    (tail.getUint32(end, true) !== 0x06054b50 ||
      tail.getUint16(end + 20, true) + end + 22 !== tail.byteLength)
  ) {
    end--;
  }
  check(end >= 0 && tail.getUint32(end + 4, true) === 0);
  const count = tail.getUint16(end + 10, true);
  const size = tail.getUint32(end + 12, true);
  const offset = tail.getUint32(end + 16, true);
  check(count && count <= (strict ? 4099 : 4096) && tail.getUint16(end + 8, true) === count);
  check(size <= 8 * MiB && offset + size === start + end);
  check(!strict || tail.getUint16(end + 20, true) === 0);
  const buffer = await file.slice(offset, offset + size).arrayBuffer();
  return parseDirectory(buffer, count, offset, strict);
}

function parseDirectory(buffer, count, offset, strict) {
  const size = buffer.byteLength;
  const dir = new DataView(buffer);
  const entries = new Map();
  let pos = 0;
  for (let i = 0; i < count; i++) {
    check(pos + 46 <= size && dir.getUint32(pos, true) === 0x02014b50);
    const word = (at) => dir.getUint16(pos + at, true);
    const integer = (at) => dir.getUint32(pos + at, true);
    const length = word(28);
    const extra = word(30) + word(32);
    const flags = word(8);
    const method = word(10);
    const platform = dir.getUint8(pos + 5);
    const mode = integer(38) >>> 28;
    check(pos + 46 + length + extra <= size && length && !word(34));
    const raw = new Uint8Array(buffer, pos + 46, length);
    const name = decoder.decode(raw);
    check(cleanName(name) && !entries.has(name));
    check([0, 8].includes(method) && !(flags & ~0x080e) && integer(24) <= 128 * MiB);
    check(platform !== 3 || [0, 4, 8].includes(mode));
    if (strict) {
      check([0, 3].includes(platform) && [10, 20].includes(word(6)));
      check(!method && !extra && !(flags & ~0x0800) && !name.endsWith("/"));
      check(!(integer(38) & 0x18) && (!mode || mode === 8));
    }
    entries.set(name, {
      header: new Uint8Array(buffer, pos + 6, 22),
      raw,
      flags,
      method,
      crc: integer(16),
      compressed: integer(20),
      size: integer(24),
      offset: integer(42),
    });
    pos += 46 + length + extra;
  }
  check(pos === size);
  const sorted = [...entries.values()].sort((a, b) => a.offset - b.offset);
  check(!sorted[0].offset);
  for (const [i, entry] of sorted.entries()) {
    entry.end = sorted[i + 1]?.offset ?? offset;
    check(entry.offset + 30 + entry.raw.length + entry.compressed <= entry.end);
  }
  return entries;
}

async function entryStream(file, entry, strict) {
  const { raw, header, offset, flags, compressed, method, size } = entry;
  const local = new DataView(await file.slice(offset, offset + 30 + raw.length).arrayBuffer());
  check(local.getUint32(0, true) === 0x04034b50 && local.getUint16(26, true) === raw.length);
  check(raw.every((v, i) => v === local.getUint8(30 + i)));
  const descriptor = Boolean(flags & 8);
  check(header.every((v, i) => (descriptor && i >= 10) || v === local.getUint8(4 + i)));
  const extra = local.getUint16(28, true);
  const start = offset + local.byteLength + extra;
  const end = start + compressed;
  check(end <= entry.end && (!strict || (!extra && end === entry.end)));
  if (descriptor) {
    const length = entry.end - end;
    check(length === 12 || length === 16);
    const fields = new DataView(await file.slice(end, entry.end).arrayBuffer());
    check(length === 12 || fields.getUint32(0, true) === 0x08074b50);
    check(
      fields.getUint32(length - 12, true) === entry.crc &&
        fields.getUint32(length - 8, true) === compressed &&
        fields.getUint32(length - 4, true) === size,
    );
  } else {
    check(end === entry.end);
  }
  check(method || compressed === size);
  const stream = file.slice(start, end).stream();
  return method ? stream.pipeThrough(new DecompressionStream("deflate-raw")) : stream;
}

export async function openArchive(file, isCurrent = () => true, { strict = false } = {}) {
  const entries = await readDirectory(file, strict);
  let remaining = (strict ? 1024 : 128) * MiB;
  let xmlBytes = 64 * MiB;
  let reads = 0;
  async function bytes(name) {
    const entry = entries.get(name);
    check(entry && !name.endsWith("/") && entry.size <= remaining);
    remaining -= entry.size;
    const output = new Uint8Array(entry.size);
    let written = 0;
    for await (const chunk of await entryStream(file, entry, strict)) {
      if (!isCurrent()) {
        throw new DOMException("已取消读取。", "AbortError");
      }
      check(written + chunk.length <= output.length);
      output.set(chunk, written);
      written += chunk.length;
    }
    check(written === output.length && crc32(output) === entry.crc);
    return output;
  }
  async function text(name) {
    const size = entries.get(name)?.size;
    check(++reads <= 4096 && size <= 16 * MiB && size <= xmlBytes);
    xmlBytes -= size;
    return decoder.decode(await bytes(name));
  }
  return { names: [...entries.keys()], has: (name) => entries.has(name), bytes, text };
}
