import { fileURLToPath } from "node:url";

const origin = "https://pageloop.invalid";
const mib = 1024 * 1024;

function frameSize(header, limit) {
  const length = header.readUInt32LE();
  if (length === 0 || length > limit) {
    throw new Error("无效帧长");
  }
  return length;
}

// Rust 依次发送清单、教材、可选题库。帧头也可能跨越两次管道读取。
// 按浏览器的请求分块交付，避免 Playwright 一次编码整个大文件。
async function* inputParts() {
  // 包内 library.json 最多 8 MiB。重开后的首帧另含代号和版本。
  let limit = 8 * mib + 80;
  let remaining = 0;
  let buffer = Buffer.alloc(4);
  let used = 0;
  for await (const chunk of process.stdin) {
    let offset = 0;
    while (offset < chunk.length) {
      const copied = chunk.copy(buffer, used, offset);
      used += copied;
      offset += copied;
      if (used < buffer.length) {
        continue;
      }
      if (remaining === 0) {
        remaining = frameSize(buffer, limit);
        limit = 128 * mib;
      } else {
        yield { body: buffer, headers: { "x-remaining": String(remaining) } };
        remaining -= used;
      }
      buffer = Buffer.alloc(remaining ? Math.min(remaining, 4 * mib) : 4);
      used = 0;
    }
  }
  if (used || remaining) {
    throw new Error("输入不完整");
  }
}

async function compile() {
  const { build } = await import("vite");
  const { output } = await build({
    root: fileURLToPath(new URL("../", import.meta.url)),
    configFile: false,
    publicDir: false,
    logLevel: "silent",
    build: {
      write: false,
      rolldownOptions: {
        input: fileURLToPath(
          new URL("../src/persistence/backup/backup-validation.ts", import.meta.url),
        ),
        preserveEntrySignatures: "strict",
        output: { entryFileNames: "validator.js" },
      },
    },
  });
  const files = new Map();
  for (const file of output) {
    const body = file.type === "chunk" ? file.code : Buffer.from(file.source);
    const contentType = /\.m?js$/.test(file.fileName)
      ? "text/javascript"
      : "application/octet-stream";
    files.set(new URL(file.fileName, origin).href, { body, contentType });
  }
  return files;
}

async function validate(page, files) {
  const input = inputParts();
  await page.route("**/*", async (route) => {
    const url = route.request().url();
    if (url === `${origin}/`) {
      return route.fulfill({ contentType: "text/html", body: "<!DOCTYPE html>" });
    }
    if (url === `${origin}/input`) {
      const part = await input.next().catch(() => null);
      return route.fulfill(part?.value ?? { status: 400 });
    }
    const file = files.get(url);
    return file ? route.fulfill(file) : route.abort();
  });
  await page.goto(origin);
  const status = await page.evaluate(async () => {
    const { validateBackupContents } = await import("/validator.js");
    let failure = 1;
    async function readFrame(bytes, offset = 0) {
      failure = 2;
      const response = await fetch("/input");
      if (!response.ok) {
        throw new Error("读取失败");
      }
      const frame = bytes ?? new Uint8Array(Number(response.headers.get("x-remaining")));
      const part = new Uint8Array(await response.arrayBuffer());
      frame.set(part, offset);
      const next = offset + part.length;
      failure = 1;
      return next === frame.length ? frame : readFrame(frame, next);
    }
    const text = new TextDecoder("utf-8", { fatal: true }).decode(await readFrame());
    const { version, revision, nextMaterialId, materials } = JSON.parse(text);
    if (version !== 1 || !Array.isArray(materials)) {
      throw new Error("无效清单");
    }
    try {
      await validateBackupContents({
        load: async () => ({ version, revision, nextMaterialId, materials }),
        readAsset: () => readFrame(),
      });
      return 0;
    } catch {
      return failure;
    }
  });
  if (status === 0 && !(await input.next()).done) {
    throw new Error("存在多余输入");
  }
  return status;
}

// 独立于页面计时，解析器卡住时也能关闭浏览器。仅通过退出码交给 Rust 输出脱敏提示。
let browser;
const deadline = setTimeout(() => {
  process.stdin.destroy();
  if (!browser) {
    process.exit(2);
  }
  setTimeout(() => process.exit(2), 3000).unref();
  void browser.close().finally(() => process.exit(2));
}, 120_000);
try {
  const { chromium } = await import("playwright");
  const files = await compile();
  browser = await chromium.launch();
  const page = await browser.newPage({ offline: true, serviceWorkers: "block" });
  process.exitCode = await validate(page, files);
} catch {
  process.exitCode = 2;
} finally {
  process.stdin.destroy();
  await browser?.close().catch(() => {
    process.exitCode = 2;
  });
  clearTimeout(deadline);
}
