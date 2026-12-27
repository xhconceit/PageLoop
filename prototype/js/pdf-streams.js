import { byteString, check, hexBytes } from "./pdf-syntax.js";

import { sequential } from "./sequence.js";

function ascii85(input) {
  const output = new Uint8Array(input.length * 4);
  let length = 0;
  let value = 0;
  let digits = 0;
  function write(count) {
    check(value <= 0xffffffff);
    for (let j = 0; j < count; j++) {
      output[length++] = value >>> (24 - j * 8);
    }
    value = 0;
    digits = 0;
  }
  for (const code of input) {
    if (code === 126) {
      break;
    }
    if (code === 122 && !digits) {
      write(4);
    } else if (code > 32) {
      check(code >= 33 && code <= 117);
      value = value * 85 + code - 33;
      if (++digits === 5) {
        write(4);
      }
    }
  }
  check(digits !== 1);
  if (digits > 0) {
    for (let i = digits; i < 5; i++) {
      value = value * 85 + 84;
    }
    write(digits - 1);
  }
  return output.subarray(0, length);
}

function adjust(filter, a, b, c) {
  switch (filter) {
    case 0:
      return 0;
    case 1:
      return a;
    case 2:
      return b;
    case 3:
      return (a + b) >> 1;
    case 4: {
      const x = Math.abs(b - c);
      const y = Math.abs(a - c);
      const z = Math.abs(a + b - 2 * c);
      return x <= y && x <= z ? a : y <= z ? b : c;
    }
    default:
      throw new SyntaxError();
  }
}

// 扫描图像和压缩交叉引用表常使用 PNG 行预测。
function undoPrediction(
  input,
  { Predictor = 1, Columns = 1, Colors = 1, BitsPerComponent = 8 } = {},
) {
  if (Predictor === 1) {
    return input;
  }
  const pixel = Math.ceil((Colors * BitsPerComponent) / 8);
  const row = Math.ceil((Columns * Colors * BitsPerComponent) / 8);
  const offset = Predictor === 2 ? 0 : 1;
  check(pixel > 0 && row > 0 && input.length % (row + offset) === 0);
  return reconstruct(input, row, pixel, offset);
}

function reconstruct(input, row, pixel, offset) {
  let position = 0;
  for (let i = 0; i < input.length; ) {
    const filter = offset ? input[i++] : 1;
    for (let x = 0; x < row; x++) {
      const left = x < pixel ? 0 : input[position - pixel];
      const above = input[position - row] ?? 0;
      const diagonal = x < pixel ? 0 : (input[position - row - pixel] ?? 0);
      input[position++] = input[i++] + adjust(filter, left, above, diagonal);
    }
  }
  return input.subarray(0, position);
}

async function inflate(data, params, current) {
  let size = 0;
  const limit = new TransformStream({
    transform(chunk, controller) {
      size += chunk.byteLength;
      check(size <= 128 * 1024 * 1024 && current());
      controller.enqueue(chunk);
    },
  });
  const result = new Blob([data])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"))
    .pipeThrough(limit);
  return undoPrediction(
    new Uint8Array(await new Response(result).arrayBuffer()),
    params ?? undefined,
  );
}

export async function decodeStream(dictionary, current) {
  const { Filter, DecodeParms } = dictionary;
  let bytes = dictionary.data;
  check(bytes && current());
  const filters = [Filter].flat().filter(Boolean);
  const params = [DecodeParms].flat();
  await sequential(filters, async (filter) => {
    switch (filter) {
      case "/ASCII85Decode":
      case "/A85":
        bytes = ascii85(bytes);
        break;
      case "/ASCIIHexDecode":
      case "/AHx":
        bytes = hexBytes(byteString(bytes).split(">")[0]);
        break;
      case "/FlateDecode":
      case "/Fl":
        bytes = await inflate(bytes, params.shift(), current);
        return;
      case "/DCTDecode":
      case "/DCT":
        check(dictionary.Subtype === "/Image");
        break;
      default:
        throw new SyntaxError();
    }
    params.shift();
  });
  return bytes;
}
