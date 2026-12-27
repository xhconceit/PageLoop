import { groupQuestions } from "./practice-progress.js";
import { isRecord, isText, readQuestion, validQuizFileName, validRecord } from "./quiz.js";

const validName = (name) => isText(name) && !/[\\/:\p{Cc}]/u.test(name);
const positive = (n) => Number.isSafeInteger(n) && n > 0;
const within = (n, limit) => Number.isSafeInteger(n) && n >= 0 && n < limit;
const ratio = (n) => Number.isFinite(n) && n >= 0 && n <= 1;
const validId = (value) => typeof value === "string" && /^[a-zA-Z0-9_-]+$/.test(value);

function distinctIds(list) {
  return (
    Array.isArray(list) &&
    list.every((entry) => isRecord(entry) && validId(entry.id)) &&
    new Set(list.map((entry) => entry.id)).size === list.length
  );
}

export const isTextbookHeading = (line) => /^\d+(?:\.\d+)+\s+\S/.test(line.trim());

function validSection(section, format) {
  const { title, paragraphs, lineNumber, lines, illustration, aliases } = section;
  return (
    isText(title) &&
    Array.isArray(paragraphs) &&
    (paragraphs.length > 0 ||
      (["TXT", "MD"].includes(format) &&
        isTextbookHeading(title) &&
        positive(lineNumber) &&
        Array.isArray(lines) &&
        illustration === undefined)) &&
    paragraphs.every(isText) &&
    (lineNumber === undefined || positive(lineNumber)) &&
    (lines === undefined ||
      (Array.isArray(lines) && lines.length === paragraphs.length && lines.every(positive))) &&
    (aliases === undefined || (Array.isArray(aliases) && aliases.every(isText))) &&
    (illustration === undefined || illustration === "routing")
  );
}

function validArea(area) {
  if (!isRecord(area)) {
    return false;
  }
  const { left, right, top, bottom } = area;
  return (
    [left, right, top, bottom].every((value) => within(value, 10001)) &&
    left < right &&
    top < bottom
  );
}

export function validRange(section, range) {
  if (!isRecord(range) || !section) {
    return false;
  }
  const { startParagraph: p, startOffset: i, endParagraph: q, endOffset: j } = range;
  const { paragraphs } = section;
  return (
    within(p, paragraphs.length) &&
    within(q, paragraphs.length) &&
    within(i, paragraphs[p].length + 1) &&
    within(j, paragraphs[q].length + 1) &&
    (p < q || (p === q && i < j))
  );
}

function validPages(pages, counts) {
  return (
    isRecord(pages) &&
    Object.entries(pages).every(([key, page]) => positive(page) && page <= counts.get(key))
  );
}

function validPractice(material) {
  const { practice } = material;
  if (
    !isRecord(practice) ||
    Object.keys(practice).some((k) => k !== "pages" && k !== "independent")
  ) {
    return false;
  }
  const linked = new Map();
  const custom = new Map();
  for (const group of groupQuestions(material).ordered) {
    const counts = group.index === null ? custom : linked;
    counts.set(String(group.pageKey), group.questions.length);
  }
  if (!validPages(practice.pages, linked)) {
    return false;
  }
  const { independent } = practice;
  if (!custom.size) {
    return !("independent" in practice);
  }
  if (!isRecord(independent) || Object.keys(independent).length !== 2) {
    return false;
  }
  const { activeGroup, pages } = independent;
  const active =
    activeGroup === null
      ? linked.size > 0
      : positive(activeGroup) && custom.has(String(activeGroup));
  return active && validPages(pages, custom);
}

export function validateMaterial(material, index = 0) {
  const {
    title,
    fileName,
    bookDigest,
    format,
    sections,
    selectedSectionIndex,
    readingPosition,
    questions,
    quizFileName,
    answers,
  } = material;
  function check(ok, message) {
    if (!ok) {
      throw new Error(`第 ${index + 1} 份资料的${message}。`);
    }
  }

  check(
    isText(title) &&
      validName(fileName) &&
      ["TXT", "PDF", "EPUB", "DOCX", "MD"].includes(format) &&
      Number.isSafeInteger(material.updatedAt),
    "名称、格式或时间无效",
  );
  check(
    bookDigest === undefined ||
      (typeof bookDigest === "string" && /^[0-9a-f]{64}$/.test(bookDigest)),
    "教材来源标识无效",
  );
  check(
    distinctIds(sections) && sections.length && sections.every((s) => validSection(s, format)),
    "章节内容或编号无效",
  );
  check(within(selectedSectionIndex, sections.length), "阅读章节越界");
  if (readingPosition != null) {
    check(
      isRecord(readingPosition) && ratio(readingPosition.x) && ratio(readingPosition.y),
      "阅读位置无效",
    );
  }
  check(
    Array.isArray(questions) &&
      (questions.length ? validQuizFileName(quizFileName) : quizFileName === null),
    "题库文件和题目不一致",
  );
  const verified = questions.map((question, i) => readQuestion(question, i, true));
  check(!("practice" in material) || validPractice(material), "练习分组或题序无效");
  check(isRecord(answers), "作答记录格式无效");
  for (const [number, record] of Object.entries(answers)) {
    const q = verified[Number(number) - 1];
    check(
      q && String(q.number) === number && validRecord(q, record),
      `第 ${number} 题作答记录无效`,
    );
  }
  validateNotes(material, check);
}

function validNoteRange(section, { range, quote, area }) {
  if (area || !validRange(section, range) || !isText(quote)) {
    return false;
  }
  const { startParagraph, startOffset, endParagraph, endOffset } = range;
  const lines = section.paragraphs.slice(startParagraph, endParagraph + 1);
  lines[lines.length - 1] = lines.at(-1).slice(0, endOffset);
  lines[0] = lines[0].slice(startOffset);
  return lines.join("\n") === quote;
}

function validateNotes({ notes, highlights, sections, format }, check) {
  check(distinctIds(notes) && distinctIds(highlights), "笔记或标注编号重复或无效");
  for (const note of notes) {
    check(
      within(note.sectionIndex, sections.length) &&
        isText(note.sectionTitle) &&
        typeof note.quote === "string" &&
        typeof note.updatedAt === "string" &&
        typeof note.content === "string" &&
        (note.area == null ? isText(note.content) : format === "PDF" && validArea(note.area)),
      "笔记或图片摘录无效",
    );
    if (note.range != null) {
      check(validNoteRange(sections[note.sectionIndex], note), "笔记摘录位置与原文不符");
    }
  }
  for (const mark of highlights) {
    check(
      within(mark.sectionIndex, sections.length) &&
        isText(mark.quote) &&
        ["highlight", "underline"].includes(mark.style) &&
        (mark.range == null || validRange(sections[mark.sectionIndex], mark.range)),
      "标注位置无效",
    );
  }
}

// 正常启动、预检、导出和回退调用同一套检查。保留旧记录原文，不丢弃任何一册或一道题。
export function validateLibrary(library) {
  if (
    !isRecord(library) ||
    !Number.isSafeInteger(library.revision) ||
    library.revision < 0 ||
    !positive(library.nextMaterialId) ||
    !distinctIds(library.materials) ||
    library.materials.length > 2048
  ) {
    throw new Error("资料库的版本、下一编号或资料列表无效。");
  }
  for (const [index, material] of library.materials.entries()) {
    // 旧版原型使用 mat-时间戳，新编号单独使用 book- 前缀。
    if (/^book-\d+$/.test(material.id) && Number(material.id.slice(5)) >= library.nextMaterialId) {
      throw new Error("下一编号与已有资料冲突。");
    }
    validateMaterial(material, index);
  }
}

export function validatePreviousGenerations(points, active) {
  const seen = new Set([active]);
  if (!isText(active) || !Array.isArray(points)) {
    throw new Error("资料库代号或旧库列表无效。");
  }
  for (const point of points) {
    validateLibrary(point);
    if (
      !isText(point.generation) ||
      seen.has(point.generation) ||
      !within(point.objectCount, 4097) ||
      !Number.isSafeInteger(point.totalBytes) ||
      point.totalBytes < 0 ||
      point.materialCount !== point.materials.length ||
      !Number.isFinite(Date.parse(point.createdAt))
    ) {
      throw new Error("旧库的代号、保留时间或数量无效。");
    }
    seen.add(point.generation);
  }
}

// 在整库范围内判重，列表检索和导入复用菜单显示相同编号。
export function displayNumber(material) {
  const match = /^book-(\d+)$/.exec(material.id);
  return match ? Number(match[1]) : material.id;
}

export function materialLabels(materials) {
  const names = new Set();
  const repeated = new Set();
  for (const { title } of materials) {
    if (names.has(title)) {
      repeated.add(title);
    }
    names.add(title);
  }
  return new Map(
    materials.map((m) => [
      m.id,
      repeated.has(m.title) ? `#${displayNumber(m)} · ${m.title}` : m.title,
    ]),
  );
}
