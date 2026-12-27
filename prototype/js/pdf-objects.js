import { decodeStream } from "./pdf-streams.js";
import { byteString, check, PdfReader, Ref } from "./pdf-syntax.js";
import { sequential } from "./sequence.js";

export class LockedPdf extends Error {}

// 只沿最后一版交叉引用表与目录读取对象。图像字节中出现的 obj、endstream 等文本不参与搜寻。
function indirectObject(source, offset, expected, resolve) {
  const input = new PdfReader(source.text, offset);
  const number = input.integer();
  const generation = input.integer();
  check(input.word() === "obj");
  if (expected) {
    check(expected.number === number && expected.generation === generation);
  }
  const value = input.read();
  const next = input.word();
  if (next === "stream") {
    const eol = /^[ \t]*(?:\r\n?|\n)/.exec(source.text.slice(input.pos, input.pos + 64));
    check(eol);
    const start = input.pos + eol[0].length;
    const length = resolve(value.Length);
    check(Number.isSafeInteger(length) && length >= 0 && start + length <= source.bytes.length);
    input.pos = start + length;
    value.data = source.bytes.subarray(start, input.pos);
    check(input.word() === "endstream" && input.word() === "endobj");
  } else {
    check(next === "endobj");
  }
  return value;
}

function addRange(locations, first, count, read) {
  check(Number.isSafeInteger(first) && first >= 0 && Number.isSafeInteger(first + count));
  check(Number.isSafeInteger(count) && count >= 0 && count <= 1000000);
  for (let i = first; i < first + count; i++) {
    const [kind, source, index] = read();
    if (!locations.has(i)) {
      locations.set(i, { kind, source, index });
    }
  }
}

function table(reader, locations) {
  check(reader.word() === "xref");
  while (reader.skip() && !reader.text.startsWith("trailer", reader.pos)) {
    const first = reader.integer();
    const count = reader.integer();
    addRange(locations, first, count, () => {
      const offset = reader.integer();
      const generation = reader.integer();
      const marker = reader.word();
      check(marker === "n" || marker === "f");
      return [Number(marker === "n"), offset, generation];
    });
  }
  check(reader.word() === "trailer");
  return reader.read();
}

async function compressedTable(source, offset, locations) {
  const trailer = indirectObject(source, offset, null, (v) => v);
  const { W, Index = [0, trailer.Size] } = trailer;
  check(trailer.Type === "/XRef" && W.length === 3 && W.every((n) => n >= 0 && n <= 8));
  const data = await decodeStream(trailer, source.current);
  let pos = 0;
  const readRow = () =>
    W.map((width, column) => {
      if (!width && !column) {
        return 1;
      }
      let value = 0;
      for (let i = 0; i < width; i++) {
        check(pos < data.length);
        value = value * 256 + data[pos++];
      }
      return value;
    });
  for (let i = 0; i < Index.length; i += 2) {
    addRange(locations, Index[i], Index[i + 1], readRow);
  }
  return trailer;
}

async function readIndex(source, locations) {
  const match = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(source.text.slice(-4096));
  check(/^%PDF-[12]\.\d/.test(source.text) && match);
  const seen = new Set();
  const trailer = {};
  async function read(offset) {
    check(Number.isSafeInteger(offset) && offset > 0 && !seen.has(offset) && source.current());
    seen.add(offset);
    const next = source.text.startsWith("xref", offset)
      ? table(new PdfReader(source.text, offset), locations)
      : await compressedTable(source, offset, locations);
    if (next.Encrypt) {
      throw new LockedPdf();
    }
    trailer.Root ??= next.Root;
    trailer.Info ??= next.Info;
    if (next.XRefStm) {
      await compressedTable(source, next.XRefStm, locations);
    }
    if (next.Prev) {
      await read(next.Prev);
    }
  }
  await read(Number(match[1]));
  return trailer;
}

async function unpack(stream, id, locations, current) {
  const { N, First } = stream;
  check(stream.Type === "/ObjStm" && Number.isInteger(N) && N > 0);
  const reader = new PdfReader(byteString(await decodeStream(stream, current)));
  for (let i = 0; i < N; i++) {
    const number = reader.integer();
    const relative = reader.integer();
    const target = locations.get(number);
    if (target?.kind === 2 && target.source === id && target.index === i) {
      target.value = new PdfReader(reader.text, First + relative).read();
    }
  }
}

export async function openPdf(bytes, current) {
  const source = { text: byteString(bytes), bytes, current };
  const locations = new Map();
  const reading = new Set();
  const trailer = await readIndex(source, locations);

  function resolve(ref) {
    if (!(ref instanceof Ref)) {
      return ref;
    }
    const number = ref.number;
    const entry = locations.get(number);
    check(entry && (entry.kind === 2 ? ref.generation === 0 : entry.index === ref.generation));
    if (!Object.hasOwn(entry, "value")) {
      check(entry.kind === 1 && !reading.has(number) && reading.size < 32);
      reading.add(number);
      entry.value = indirectObject(source, entry.source, ref, resolve);
      reading.delete(number);
    }
    return entry.value;
  }

  const groups = new Set();
  for (const entry of locations.values()) {
    if (entry.kind === 2) {
      groups.add(entry.source);
    }
  }
  await sequential([...groups], (id) => unpack(resolve(new Ref(id, 0)), id, locations, current));
  const catalog = resolve(trailer.Root);
  check(catalog.Type === "/Catalog");
  const decode = (stream) => decodeStream(resolve(stream), current);
  return { resolve, decode, catalog, info: resolve(trailer.Info), current };
}
