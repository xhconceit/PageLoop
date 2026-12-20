// 在仓库根目录运行 node apps/web/scripts/rehearse-restore.mjs。只传入 ZIP 字节，不启动桌面宿主。
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { hash, randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import JSZip from "jszip";
import { chromium } from "playwright";

const root = new URL("../../../", import.meta.url);
const { identifier } = JSON.parse(readFileSync(new URL("src-tauri/tauri.conf.json", root), "utf8"));
const fixture = (name) => readFileSync(new URL(`tests/fixtures/backup-v1/${name}.zip`, root));
const digest = (bytes) => hash("sha256", bytes);

// 生成的原件没有源资料库，预检只能读到备份内的内容。
async function pack(sourceRevision, nextMaterialId, books = []) {
  const zip = new JSZip();
  const objects = new Map();
  function source(extension, override) {
    const fileName = `路由选择入门.${extension}`;
    const bytes = override ?? readFileSync(new URL(`examples/${fileName}`, root));
    const key = digest(bytes);
    objects.set(key, bytes);
    return { fileName, digest: key };
  }
  const materials = books.map(
    ({
      id,
      format,
      quiz,
      index,
      answers = {},
      notes = [],
      pages = {},
      independent,
      readingPosition,
    }) => {
      const quizBytes = typeof quiz === "object" ? Buffer.from(JSON.stringify(quiz)) : undefined;
      const noteVersion = notes.some((note) => note.area) ? 2 : 1;
      const baseVersion = independent ? 3 : noteVersion;
      return {
        id,
        materialName: "路由选择入门",
        book: source(format),
        quiz: quiz ? source("json", quizBytes) : null,
        progress: {
          version: readingPosition ? 4 : baseVersion,
          readingPosition,
          selectedSectionIndex: index,
          marks: {},
          notes,
          practice: { answers, pages, independent },
        },
      };
    },
  );
  const library = Buffer.from(JSON.stringify({ version: 1, nextMaterialId, materials }));
  const manifest = JSON.stringify({
    format: "pageloop-backup",
    formatVersion: 1,
    backupId: randomUUID(),
    createdAt: "2026-12-15T08:00:00Z",
    appVersion: "0.1.0",
    schemaVersion: 2,
    sourceGeneration: randomUUID(),
    sourceRevision,
    materialCount: materials.length,
    objectCount: objects.size,
    totalBytes: [...objects.values()].reduce((sum, bytes) => sum + bytes.length, library.length),
    library: { digest: digest(library), bytes: library.length },
    objects: [...objects.keys()]
      .sort()
      .map((key) => ({ digest: key, bytes: objects.get(key).length })),
  });
  zip.file("manifest.json", manifest);
  zip.file("manifest.sha256", digest(manifest));
  zip.file("library.json", library);
  for (const [key, bytes] of objects) {
    zip.file(`objects/${key}`, bytes, { createFolders: false });
  }
  return zip.generateAsync({ type: "nodebuffer", compression: "STORE" });
}

function buildChecker() {
  const output = execFileSync(
    "cargo",
    [
      "build",
      "--locked",
      "--manifest-path",
      "src-tauri/Cargo.toml",
      "--example",
      "check_backup",
      "--message-format=json-render-diagnostics",
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  );
  for (const line of output.trim().split("\n")) {
    const { target, executable } = JSON.parse(line);
    if (target?.name === "check_backup" && typeof executable === "string") {
      return executable;
    }
  }
  throw new Error("未找到预检程序");
}

function checkReleased(home, zip) {
  for (const parent of [home, join(home, "Library", "Application Support")]) {
    for (const id of [identifier, "com.tauri.dev"]) {
      assert.ok(!existsSync(join(parent, id)));
      assert.ok(!existsSync(join(parent, `.${id}.pageloop`)));
      assert.ok(!existsSync(join(parent, `.${id}.pageloop.lock`)));
    }
  }
  const trials = readdirSync(home).filter((entry) => entry.startsWith("pageloop-trial-"));
  assert.equal(trials.length, 1);
  const folder = join(home, trials[0]);
  const metadata = lstatSync(folder);
  assert.ok(metadata.isDirectory());
  // Windows 的访问控制列表不反映在 POSIX 权限位中。
  assert.ok(process.platform === "win32" || (metadata.mode & 0o077) === 0);
  assert.deepEqual(readdirSync(folder).sort(), ["objects", "pageloop.db", "recovery"]);
  const digests = readdirSync(join(folder, "objects")).sort();
  assert.deepEqual(
    digests.map((key) => `objects/${key}`),
    zip
      .file(/^objects\//)
      .map(({ name }) => name)
      .sort(),
  );
  assert.deepEqual(readdirSync(join(folder, "recovery")), []);
  for (const name of ["pageloop.db", ...digests.map((key) => join("objects", key))]) {
    const file = lstatSync(join(folder, name));
    assert.ok(file.isFile());
    assert.equal(file.size, 0);
  }
}

const checker = buildChecker();
async function preflight(input, expectedStatus) {
  const home = mkdtempSync(join(tmpdir(), "pageloop-rehearsal-"));
  // 复用已安装的浏览器。每次重新分配空白主目录、数据目录和工作目录。
  const result = spawnSync(checker, ["--preflight"], {
    cwd: home,
    input,
    encoding: "utf8",
    env: {
      ...process.env,
      HOME: home,
      CFFIXED_USER_HOME: home,
      USERPROFILE: home,
      XDG_DATA_HOME: home,
      LOCALAPPDATA: home,
      APPDATA: home,
      TMPDIR: home,
      TEMP: home,
      TMP: home,
      PLAYWRIGHT_BROWSERS_PATH:
        process.env.PLAYWRIGHT_BROWSERS_PATH ??
        chromium.executablePath().split(/[/\\]chromium-\d+[/\\]/)[0],
    },
  });
  assert.ifError(result.error);
  assert.equal(result.status, expectedStatus, result.stderr);
  const zip = await JSZip.loadAsync(input);
  checkReleased(home, zip);
  return { zip, stdout: result.stdout, stderr: result.stderr };
}

const generations = new Set();
async function accept(name, input) {
  const { stdout, zip } = await preflight(input, 0);
  const { generation, ...receipt } = JSON.parse(stdout);
  const {
    backupId,
    createdAt,
    sourceGeneration,
    sourceRevision,
    materialCount,
    objectCount,
    totalBytes,
  } = JSON.parse(await zip.file("manifest.json").async("string"));
  const { nextMaterialId } = JSON.parse(await zip.file("library.json").async("string"));
  assert.match(generation, /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
  assert.notEqual(generation, sourceGeneration);
  assert.ok(!generations.has(generation));
  generations.add(generation);
  assert.deepEqual(receipt, {
    backupId,
    createdAt,
    sourceGeneration,
    sourceRevision,
    materialCount,
    objectCount,
    totalBytes,
    sha256: digest(input),
    revision: 0,
    sourceNextMaterialId: nextMaterialId,
    nextMaterialId,
  });
  process.stdout.write(
    `${name}通过，来源版本 ${sourceRevision}，资料 ${materialCount}，原件 ${objectCount}，下一编号 ${nextMaterialId}。\n`,
  );
}

async function reject(name, input) {
  const { stdout, stderr } = await preflight(input, 1);
  assert.equal(stdout, "");
  assert.match(stderr, /教材、题库或学习记录未通过试读/);
  process.stdout.write(`${name}已在业务试读时拒绝。\n`);
}

await accept("空库", await pack(0, 1));
await accept("移除全部资料", await pack(12, 9));
await accept("迁移后有书无题库", await pack(0, 16, [{ id: 7, format: "txt", index: 1 }]));
const formats = [
  { id: 9, format: "docx", quiz: true, index: 1 },
  { id: 2, format: "txt", index: 0 },
  { id: 7, format: "epub", quiz: true, index: 1 },
  {
    id: 3,
    format: "pdf",
    quiz: true,
    index: 1,
    answers: {
      2: {
        draft: "改答",
        submitted: "/16",
        result: "incorrect",
        retrying: true,
        history: [{ round: 1, submitted: "/8", result: "incorrect" }],
      },
    },
  },
];
await accept("四种格式、共享题库和多轮作答", await pack(20, 11, formats));
const clip = {
  sectionIndex: 1,
  range: null,
  area: { left: 0, top: 900, right: 10000, bottom: 8500 },
  content: "",
};
const illustrated = {
  ...formats[3],
  notes: [clip, { sectionIndex: 1, range: null, content: "整页" }],
};
await accept("PDF 图片摘录和整页笔记", await pack(21, 11, formats.with(3, illustrated)));
await reject(
  "图片摘录页码越界",
  await pack(22, 11, [{ ...illustrated, notes: [{ ...clip, sectionIndex: 2 }] }]),
);
// 第 2 页和第 2 题开头的自定义章节各有一份进度，试读时两者不能混用。
const mixed = {
  ...illustrated,
  quiz: {
    questions: [
      { section: "第 2 页", prompt: "选择依据？", referenceAnswer: "最长匹配" },
      { section: "课后复习", prompt: "选 /16 还是 /24？", referenceAnswer: "/24" },
      { section: "课后复习", prompt: "为什么？", referenceAnswer: "/24 的前缀更长" },
    ],
  },
  pages: { 2: 1 },
  independent: { activeGroup: 2, pages: { 2: 2 } },
};
const following = { ...mixed, id: 4, independent: { activeGroup: null, pages: { 2: 1 } } };
await accept("PDF 页码、独立章节与图片摘录", await pack(23, 11, [mixed, following]));
await accept(
  "正文节内位置和含独立章节、图片摘录的 PDF 页内位置",
  await pack(26, 11, [
    { ...formats[1], readingPosition: { left: 0, top: 639000 } },
    { ...mixed, readingPosition: { left: 230000, top: 1000000 } },
  ]),
);
await reject(
  "独立章节组内题序越界",
  await pack(24, 11, [{ ...mixed, independent: { activeGroup: 2, pages: { 2: 3 } } }]),
);
await reject(
  "使用非首题题号作为独立章节编号",
  await pack(25, 11, [{ ...mixed, independent: { activeGroup: 3, pages: {} } }]),
);
const shared = fixture("valid");
await accept("同名书共享教材和题库", shared);
await accept("重复选择同一备份", shared);
await reject("题号越界", fixture("invalid-question"));
await reject("UTF-16 摘录越界", fixture("invalid-range"));
await reject("PDF 页码越界", await pack(20, 11, formats.with(3, { ...formats[3], index: 2 })));
