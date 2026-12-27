import { readBook } from "./import-files.js";
import { validateLibrary } from "./library-data.js";
import {
  gradeObjectiveAnswer,
  isRecord,
  isText,
  parseCheckedJson,
  parseQuizJson,
  readQuizText,
  validAnswerValue,
} from "./quiz.js";
import { quoteFromRange, rangeFromOffsets } from "./text-marks.js";

const MiB = 1024 * 1024;
const uuid = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/iu;
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const positive = (value) => Number.isSafeInteger(value) && value > 0;
const index = (value) => Number.isSafeInteger(value) && value >= 0;

function check(condition, part) {
  if (!condition) {
    throw new Error(`备份中的${part}无效，请核对来源或选择其他备份。`);
  }
}

function fields(value, required, optional = []) {
  return (
    isRecord(value) &&
    required.every((key) => Object.hasOwn(value, key)) &&
    Object.keys(value).every((key) => required.includes(key) || optional.includes(key))
  );
}

function json(bytes, label) {
  let text;
  try {
    text = decoder.decode(bytes);
  } catch {
    throw new Error(`${label}文字编码无效，请选择其他备份。`);
  }
  return parseCheckedJson(text, label, 131072);
}

async function digest(bytes) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)).toHex();
}

function validEntry(value, limit) {
  return (
    fields(value, ["digest", "bytes"]) &&
    typeof value.digest === "string" &&
    /^[0-9a-f]{64}$/u.test(value.digest) &&
    positive(value.bytes) &&
    value.bytes <= limit
  );
}

function validTimestamp(value) {
  if (
    !isText(value) ||
    !/^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+00:00)$/iu.test(value)
  ) {
    return false;
  }
  const date = new Date(value);
  // Date 会自动把 2 月 30 日等日期进到下一月，不能将修正后的时间当作合法来源。
  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 19) === value.slice(0, 19).toUpperCase()
  );
}

async function readManifest(archive) {
  const bytes = await archive.bytes("manifest.json");
  check(
    bytes.length <= 512 * 1024 && (await archive.text("manifest.sha256")) === (await digest(bytes)),
    "清单摘要",
  );
  const manifest = json(bytes, "备份清单");
  check(
    fields(manifest, [
      "format",
      "formatVersion",
      "backupId",
      "sourceGeneration",
      "createdAt",
      "appVersion",
      "schemaVersion",
      "sourceRevision",
      "materialCount",
      "objectCount",
      "totalBytes",
      "library",
      "objects",
    ]) &&
      manifest.format === "pageloop-backup" &&
      manifest.formatVersion === 1 &&
      [1, 2].includes(manifest.schemaVersion) &&
      isText(manifest.appVersion) &&
      !/\p{Cc}/u.test(manifest.appVersion) &&
      new TextEncoder().encode(manifest.appVersion).length <= 128,
    "格式或版本",
  );
  check(
    isText(manifest.backupId) &&
      uuid.test(manifest.backupId) &&
      isText(manifest.sourceGeneration) &&
      uuid.test(manifest.sourceGeneration) &&
      manifest.sourceGeneration.toLowerCase() !== manifest.backupId.toLowerCase() &&
      index(manifest.sourceRevision) &&
      validTimestamp(manifest.createdAt),
    "来源或时间",
  );
  const { library, objects, objectCount } = manifest;
  check(
    validEntry(library, 8 * MiB) &&
      Array.isArray(objects) &&
      objects.length === objectCount &&
      archive.names.length === 3 + objectCount &&
      objects.every(
        (item, i) =>
          validEntry(item, 128 * MiB) &&
          (i === 0 || item.digest > objects[i - 1].digest) &&
          archive.has(`objects/${item.digest}`),
      ) &&
      manifest.totalBytes === objects.reduce((sum, item) => sum + item.bytes, library.bytes),
    "原件清单或大小",
  );
  return manifest;
}

async function checkedBytes(archive, name, entry) {
  const bytes = await archive.bytes(name);
  check(bytes.length === entry.bytes && (await digest(bytes)) === entry.digest, "文件长度或摘要");
  return bytes;
}

// 桌面端的偏移基于保留空行的正文。按源行号换成原型使用的段号和 UTF-16 段内位置。
function excerpt(section, range) {
  check(
    fields(range, ["start", "end"]) &&
      index(range.start) &&
      positive(range.end) &&
      range.start < range.end,
    "摘录范围",
  );
  const { paragraphs, lines } = section;
  const location = rangeFromOffsets(paragraphs, range.start, range.end, lines);
  if (!location) {
    throw new Error("备份中的摘录范围已超出教材正文。");
  }
  return { quote: quoteFromRange(paragraphs, location), range: location };
}

function readAnnotations(progress, sections) {
  const highlights = [];
  check(isRecord(progress.marks) && Array.isArray(progress.notes), "笔记或标注");
  for (const [key, marks] of Object.entries(progress.marks)) {
    const sectionIndex = Number(key);
    const section = sections[sectionIndex];
    check(
      section && String(sectionIndex) === key && fields(marks, ["highlight", "underline"]),
      "标注位置",
    );
    for (const style of ["highlight", "underline"]) {
      check(Array.isArray(marks[style]), "标注");
      let end = -1;
      for (const range of marks[style]) {
        check(range?.start > end, "标注顺序");
        highlights.push({
          id: `hl-${highlights.length}`,
          sectionIndex,
          style,
          ...excerpt(section, range),
        });
        end = range.end;
      }
    }
  }
  const positions = new Set();
  const notes = progress.notes.map((note, i) => {
    check(
      fields(note, ["sectionIndex", "content", "range"], ["area"]) &&
        index(note.sectionIndex) &&
        sections[note.sectionIndex],
      "笔记位置",
    );
    const { sectionIndex, content, area, range } = note;
    const section = sections[sectionIndex];
    if ("area" in note) {
      check(range === null && fields(area, ["left", "top", "right", "bottom"]), "图片摘录");
    }
    const location = area
      ? [area.left, area.top, area.right, area.bottom]
      : [range?.start, range?.end];
    const key = JSON.stringify([sectionIndex, ...location]);
    check(!positions.has(key), "重复笔记");
    positions.add(key);
    return {
      id: `note-${i}`,
      sectionIndex,
      sectionTitle: section.title,
      content,
      updatedAt: "",
      area: area ?? null,
      ...(range === null ? { quote: "" } : excerpt(section, range)),
    };
  });
  return { notes, highlights };
}

function answerValue(q, value, draft) {
  if ("answer" in q) {
    check(Array.isArray(value), "作答类型");
    if (q.type === "single_choice") {
      check((value.length === 1 && isText(value[0])) || (draft && !value.length), "单选题选项");
      return value[0] ?? "";
    }
    if (q.type === "fill_blank" && draft && !value.length) {
      return q.answer.map(() => "");
    }
  }
  return value;
}

function resultOf(result) {
  check([null, "correct", "incorrect"].includes(result), "判分结果");
  if (result === null) {
    return "pending_eval";
  }
  return result === "incorrect" ? "wrong" : "correct";
}

function readAnswer(q, record) {
  check(
    q && fields(record, ["draft", "submitted", "result", "retrying"], ["history"]),
    "题号或作答记录",
  );
  const draft = answerValue(q, record.draft, true);
  check(validAnswerValue(q, draft, true), "作答草稿");
  if (record.submitted === null) {
    check(record.result === null && !record.retrying && !("history" in record), "未提交的作答");
    return { ...record, draft, history: [] };
  }
  check(
    (record.retrying || record.draft.length === 0) &&
      Array.isArray(record.history ?? []) &&
      record.history !== null,
    "重答记录",
  );
  const submitted = answerValue(q, record.submitted, false);
  check(validAnswerValue(q, submitted), "答案");
  const result = resultOf(record.result);
  const { blankResults } = gradeObjectiveAnswer(q, submitted);
  const history = (record.history ?? []).map((attempt, i) => {
    check(fields(attempt, ["round", "submitted", "result"]) && attempt.round === i + 1, "作答轮次");
    const value = answerValue(q, attempt.submitted, false);
    check(validAnswerValue(q, value), "历史作答");
    return { round: attempt.round, value, result: resultOf(attempt.result), time: "" };
  });
  if (q.type === "fill_blank") {
    for (const [i, attempt] of history.entries()) {
      const next = history[i + 1]?.value ?? submitted;
      check(
        attempt.result !== "wrong" ||
          gradeObjectiveAnswer(q, attempt.value).blankResults.every(
            (locked, j) => !locked || attempt.value[j] === next[j],
          ),
        "填空题重答记录",
      );
    }
  }
  // 当前作答与历史轮次的判分、锁定项和选项由 validateLibrary 统一重验。
  return {
    submitted,
    result,
    retrying: record.retrying,
    draft: record.retrying ? draft : submitted,
    blankResults,
    history: history.reverse(),
    lockedBlanks:
      record.retrying && result === "wrong" && blankResults?.some(Boolean) ? blankResults : null,
  };
}

function readProgress(progress, sections, questions) {
  check(
    fields(
      progress,
      ["version", "selectedSectionIndex", "marks", "notes", "practice"],
      ["readingPosition"],
    ) &&
      fields(progress.practice, ["answers", "pages"], ["independent"]) &&
      isRecord(progress.practice.answers),
    "学习进度",
  );
  const { answers, ...practice } = progress.practice;
  const { notes, highlights } = readAnnotations(progress, sections);
  const version =
    "readingPosition" in progress
      ? 4
      : practice.independent
        ? 3
        : notes.some((note) => note.area)
          ? 2
          : 1;
  check(progress.version === version, "学习进度版本");
  const mapped = {
    practice,
    selectedSectionIndex: progress.selectedSectionIndex,
    answers: Object.fromEntries(
      Object.entries(answers).map(([number, record]) => [
        number,
        readAnswer(questions[Number(number) - 1], record),
      ]),
    ),
    notes,
    highlights,
  };
  if (version === 4) {
    const position = progress.readingPosition;
    check(
      fields(position, ["left", "top"]) &&
        index(position.left) &&
        index(position.top) &&
        (position.left || position.top),
      "阅读位置",
    );
    mapped.readingPosition = { x: position.left / 1e6, y: position.top / 1e6 };
  }
  return mapped;
}

async function parseAsset(file, quiz, isCurrent) {
  if (!quiz) {
    return readBook(file, isCurrent);
  }
  const result = parseQuizJson(await readQuizText(file), file.name);
  if (result.error) {
    throw new Error(result.error);
  }
  return { questions: result.questions };
}

// 逐份解析学习进度。共享教材和题库只解析一次，所有摘要和引用均须能对应到实际条目。
export async function readDesktopBackup(archive, isCurrent) {
  const meta = await readManifest(archive);
  const library = json(await checkedBytes(archive, "library.json", meta.library), "资料清单");
  check(
    fields(library, ["version", "materials", "nextMaterialId"]) &&
      library.version === 1 &&
      Array.isArray(library.materials) &&
      library.materials.length <= 2048 &&
      library.materials.length === meta.materialCount,
    "资料清单",
  );
  const entries = new Map(meta.objects.map((entry) => [entry.digest, entry]));
  const files = new Map();
  const parsed = new Map();
  let remaining = 1024 * MiB;
  async function readFile(ref, quiz) {
    check(
      fields(ref, ["fileName", "digest"]) &&
        isText(ref.fileName) &&
        !/[\\/:\p{Cc}]/u.test(ref.fileName) &&
        (quiz ? /\.json$/iu : /\.(txt|pdf|epub|docx)$/iu).test(ref.fileName),
      "原件名称",
    );
    const entry = entries.get(ref.digest);
    check(entry && entry.bytes <= remaining, "原件引用或总大小");
    remaining -= entry.bytes;
    const key = JSON.stringify([entry.digest, ref.fileName]);
    if (!parsed.has(key)) {
      if (!files.has(entry.digest)) {
        const bytes = await checkedBytes(archive, `objects/${entry.digest}`, entry);
        files.set(entry.digest, new Blob([bytes]));
      }
      const file = new File([files.get(entry.digest)], ref.fileName);
      parsed.set(key, await parseAsset(file, quiz, isCurrent));
    }
    if (!isCurrent()) {
      throw new DOMException("已取消预检。", "AbortError");
    }
    return { ...parsed.get(key) };
  }
  const materials = [];
  // 逐本读取，避免同时展开上千本图文教材。每册之间重新检查用户是否取消。
  async function readNext(i) {
    if (i === library.materials.length) {
      return;
    }
    const record = library.materials[i];
    check(
      fields(record, ["id", "materialName", "book", "quiz", "progress"]) &&
        positive(record.id) &&
        isText(record.materialName),
      "资料名称或编号",
    );
    const book = await readFile(record.book, false);
    const questions = record.quiz === null ? [] : (await readFile(record.quiz, true)).questions;
    materials.push({
      id: `book-${record.id}`,
      title: record.materialName,
      fileName: record.book.fileName,
      bookTitle: book.title,
      ...(book.author ? { author: book.author } : {}),
      bookDigest: book.bookDigest,
      format: book.format,
      sections: book.sections,
      updatedAt: Date.parse(meta.createdAt) - materials.length,
      quizFileName: record.quiz?.fileName ?? null,
      questions,
      ...readProgress(record.progress, book.sections, questions),
    });
    return readNext(i + 1);
  }
  await readNext(0);
  check(entries.size === files.size, "未引用原件");
  const snapshot = {
    sourceGeneration: meta.sourceGeneration,
    revision: meta.sourceRevision,
    nextMaterialId: library.nextMaterialId,
    materials,
    exportedAt: meta.createdAt,
    createdAt: meta.createdAt,
    sourceRevision: meta.sourceRevision,
    materialCount: meta.materialCount,
    objectCount: meta.objectCount,
    totalBytes: meta.totalBytes,
  };
  validateLibrary(snapshot);
  return snapshot;
}
