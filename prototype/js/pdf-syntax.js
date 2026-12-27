// PDF 字符串是字节串。不能先将整份文件解为 UTF-8，否则交叉引用表的偏移和字形编号都会改变。
export function byteString(data) {
  const parts = [];
  for (let i = 0; i < data.length; i += 8192) {
    parts.push(String.fromCharCode(...data.subarray(i, i + 8192)));
  }
  return parts.join("");
}

export function check(condition) {
  if (!condition) {
    throw new SyntaxError();
  }
}

export function hexBytes(text) {
  const hex = text.replace(/\s+/g, "");
  return Uint8Array.fromHex(hex.length % 2 ? `${hex}0` : hex);
}

export class Ref {
  constructor(number, generation) {
    this.number = number;
    this.generation = generation;
  }
}

const spaces = /[\0\t\n\f\r ]/;
const word = /[^\0\t\n\f\r ()<>[\]{}/%]+/y;
const reference = /\s+(\d+)\s+R\b/y;
const escapes = new Map(Object.entries({ n: 10, r: 13, t: 9, b: 8, f: 12 }));

export class PdfReader {
  constructor(text, pos = 0) {
    this.text = text;
    this.pos = pos;
  }

  skip() {
    const { text } = this;
    while (this.pos < text.length) {
      if (text[this.pos] === "%") {
        while (this.pos < text.length && !/[\r\n]/.test(text[this.pos])) {
          this.pos++;
        }
      } else if (spaces.test(text[this.pos])) {
        this.pos++;
      } else {
        break;
      }
    }
    return this.pos < text.length;
  }

  word() {
    this.skip();
    word.lastIndex = this.pos;
    const token = word.exec(this.text);
    check(token);
    this.pos = word.lastIndex;
    return token[0];
  }

  integer() {
    const number = Number(this.word());
    check(Number.isSafeInteger(number) && number >= 0);
    return number;
  }

  #escaped() {
    const ch = this.text[this.pos++];
    if (ch === "\r" && this.text[this.pos] === "\n") {
      this.pos++;
    }
    if (ch === "\r" || ch === "\n") {
      return null;
    }
    if (/[0-7]/.test(ch)) {
      let digits = ch;
      while (digits.length < 3 && /[0-7]/.test(this.text[this.pos])) {
        digits += this.text[this.pos++];
      }
      return Number.parseInt(digits, 8);
    }
    return escapes.get(ch) ?? ch.charCodeAt(0);
  }

  #string() {
    let depth = 1;
    const bytes = [];
    while (this.pos < this.text.length) {
      const ch = this.text[this.pos++];
      if (ch === "(") {
        depth++;
      } else if (ch === ")" && --depth === 0) {
        return Uint8Array.from(bytes);
      }
      const value = ch === "\\" ? this.#escaped() : ch.charCodeAt(0);
      if (value !== null) {
        bytes.push(value);
      }
    }
    throw new SyntaxError();
  }

  #dictionary(depth) {
    const dict = { __proto__: null };
    this.pos++;
    while (this.skip() && !this.text.startsWith(">>", this.pos)) {
      const name = this.read(depth + 1);
      check(typeof name === "string" && name.startsWith("/"));
      dict[name.slice(1)] = this.read(depth + 1);
    }
    check(this.text.startsWith(">>", this.pos));
    this.pos += 2;
    return dict;
  }

  #array(depth) {
    const list = [];
    while (this.skip() && this.text[this.pos] !== "]") {
      list.push(this.read(depth + 1));
    }
    check(this.text[this.pos++] === "]");
    return list;
  }

  #number(token) {
    const value = Number(token);
    check(Number.isFinite(value));
    if (Number.isSafeInteger(value) && value > 0) {
      reference.lastIndex = this.pos;
      const ref = reference.exec(this.text);
      if (ref) {
        this.pos = reference.lastIndex;
        return new Ref(value, Number(ref[1]));
      }
    }
    return value;
  }

  read(depth = 0) {
    check(depth < 64 && this.skip());
    const ch = this.text[this.pos++];
    switch (ch) {
      case "/": {
        word.lastIndex = this.pos;
        const name = word.exec(this.text)?.[0] ?? "";
        this.pos += name.length;
        return (
          "/" +
          name.replace(/#([\da-f]{2})/gi, (_, code) =>
            String.fromCharCode(Number.parseInt(code, 16)),
          )
        );
      }
      case "[":
        return this.#array(depth);
      case "(":
        return this.#string();
      case "<": {
        if (this.text[this.pos] === "<") {
          return this.#dictionary(depth);
        }
        const end = this.text.indexOf(">", this.pos);
        check(end >= 0);
        const bytes = hexBytes(this.text.slice(this.pos, end));
        this.pos = end + 1;
        return bytes;
      }
      default: {
        this.pos--;
        const token = this.word();
        if (token === "null") {
          return null;
        }
        if (token === "true" || token === "false") {
          return token === "true";
        }
        return /^[\d.+-]/.test(token) ? this.#number(token) : token;
      }
    }
  }
}
