import { groupQuestions } from "./practice-progress.js";
import { isRecord, isText, readQuestion, validQuizFileName, validRecord } from "./quiz.js";
import { quoteFromRange } from "./text-marks.js";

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

const mediaKey = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

function validInks(inks, text) {
  return (
    Array.isArray(inks) &&
    inks.length > 0 &&
    inks.every(
      (run, i) =>
        Array.isArray(run) &&
        run.length === 2 &&
        within(run[0], text.length) &&
        (i === 0 ? run[0] === 0 : run[0] > inks[i - 1][0]) &&
        typeof run[1] === "string" &&
        /^#[\da-f]{6}$/i.test(run[1]),
    )
  );
}

function validBox(box, text) {
  return (
    isRecord(box) &&
    [box.x, box.y, box.width, box.size].every(Number.isFinite) &&
    box.width >= 0 &&
    box.size > 0 &&
    (box.baseline === undefined || Number.isFinite(box.baseline)) &&
    Object.keys(box).every((key) =>
      ["x", "y", "size", "width", "baseline", "hidden", "inks"].includes(key),
    ) &&
    (box.inks === undefined || validInks(box.inks, text)) &&
    (box.hidden === undefined || typeof box.hidden === "boolean")
  );
}

function validMedia({ pdf, image, images, paragraphs }, format) {
  if (pdf !== undefined) {
    return (
      format === "PDF" &&
      images === undefined &&
      isRecord(pdf) &&
      [pdf.width, pdf.height].every((n) => Number.isFinite(n) && n > 0) &&
      Array.isArray(pdf.boxes) &&
      pdf.boxes.length === paragraphs.length &&
      pdf.boxes.every((box, i) => validBox(box, paragraphs[i])) &&
      (image === undefined || mediaKey(image))
    );
  }
  if (image !== undefined) {
    return false;
  }
  return (
    images === undefined ||
    (["EPUB", "DOCX"].includes(format) &&
      Array.isArray(images) &&
      images.every(
        (entry) =>
          isRecord(entry) &&
          (entry.unavailable === true
            ? !("key" in entry)
            : entry.unavailable === undefined && mediaKey(entry.key)) &&
          typeof entry.alt === "string" &&
          (entry.width === undefined || positive(entry.width)) &&
          within(entry.after, paragraphs.length + 1) &&
          (entry.offset === undefined ||
            (entry.after > 0 && within(entry.offset, paragraphs[entry.after - 1].length + 1))),
      ))
  );
}

function validSection(section, format) {
  const { title, paragraphs, lineNumber, lines, illustration, aliases } = section;
  return (
    isText(title) &&
    Array.isArray(paragraphs) &&
    validMedia(section, format) &&
    (paragraphs.length > 0 ||
      section.pdf ||
      (["DOCX", "EPUB"].includes(format) && positive(lineNumber)) ||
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

function validPractice(material, groups) {
  const { practice } = material;
  if (
    !isRecord(practice) ||
    Object.keys(practice).some((k) => !["pages", "independent"].includes(k))
  ) {
    return false;
  }
  const linked = new Map();
  const custom = new Map();
  for (const group of groups.ordered) {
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

export function syncActiveQuizFields(material) {
  const { quizzes } = material;
  if (!quizzes.length) {
    material.activeQuizId = null;
    material.quizFileName = null;
    material.questions = [];
    material.answers = {};
    material.practice = { pages: {} };
    return material;
  }
  const active = quizzes.find((q) => q.id === material.activeQuizId) ?? quizzes[0];
  material.activeQuizId = active.id;
  material.quizFileName = active.fileName;
  material.questions = active.questions;
  material.answers = active.answers;
  material.practice = active.practice;
  return material;
}

function validateQuizEntry(material, quiz, quizIndex, check) {
  check(
    validQuizFileName(quiz.fileName) && Array.isArray(quiz.questions) && quiz.questions.length > 0,
    `第 ${quizIndex + 1} 套题库文件或题目无效`,
  );
  const verified = quiz.questions.map((question, i) => readQuestion(question, i, true));
  check(isRecord(quiz.answers), `第 ${quizIndex + 1} 套题库作答记录格式无效`);
  for (const [number, record] of Object.entries(quiz.answers)) {
    const q = verified[Number(number) - 1];
    check(
      q && String(q.number) === number && validRecord(q, record),
      `第 ${quizIndex + 1} 套题库第 ${number} 题作答记录无效`,
    );
  }
  const view = { ...material, questions: quiz.questions, practice: quiz.practice };
  check(validPractice(view, groupQuestions(view)), "练习分组或题序无效");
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
  check(distinctIds(material.quizzes), "题库列表或编号无效");
  check(positive(material.nextQuizId), "下一题库编号无效");
  material.quizzes.forEach((quiz, quizIndex) => {
    check(
      /^quiz-[1-9]\d*$/.test(quiz.id) && Number(quiz.id.slice(5)) < material.nextQuizId,
      "题库编号无效",
    );
    validateQuizEntry(material, quiz, quizIndex, check);
  });
  check(
    material.quizzes.length === 0
      ? material.activeQuizId === null
      : material.quizzes.some((q) => q.id === material.activeQuizId),
    "当前选中题库无效",
  );
  syncActiveQuizFields(material);
  validateNotes(material, check);
}

function validNoteRange(section, { range, quote, area }) {
  if (area || !validRange(section, range) || !isText(quote)) {
    return false;
  }
  return quoteFromRange(section.paragraphs, range) === quote;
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

// 启动和保存使用同一套检查。不丢弃任何一册或一道题。
export function validateLibrary(library) {
  if (
    !isRecord(library) ||
    library.version !== 3 ||
    !isText(library.generation) ||
    !Number.isSafeInteger(library.revision) ||
    library.revision < 0 ||
    !positive(library.nextMaterialId) ||
    !distinctIds(library.materials) ||
    library.materials.length > 2048
  ) {
    throw new Error("资料库的版本、下一编号或资料列表无效。");
  }
  for (const [index, material] of library.materials.entries()) {
    if (/^book-\d+$/.test(material.id) && Number(material.id.slice(5)) >= library.nextMaterialId) {
      throw new Error("下一编号与已有资料冲突。");
    }
    validateMaterial(material, index);
  }
}

// 在整库范围内判重，列表检索和导入复用菜单显示相同编号。
export function displayNumber(material) {
  const match = /^book-(\d+)$/.exec(material.id);
  return match ? Number(match[1]) : material.id;
}

function numberedLabels(items, key, number) {
  const names = new Set();
  const repeated = new Set();
  for (const item of items) {
    const name = item[key];
    if (names.has(name)) {
      repeated.add(name);
    }
    names.add(name);
  }
  return new Map(
    items.map((item) => {
      const name = item[key];
      return [item.id, repeated.has(name) ? `#${number(item)} · ${name}` : name];
    }),
  );
}

export function materialLabels(materials) {
  return numberedLabels(materials, "title", displayNumber);
}

// 仅区分同一本教材内的同名题库。编号来自资料库 ID，移除或重排其他题库不影响它。
export function quizLabels(quizzes) {
  return numberedLabels(quizzes, "fileName", ({ id }) => id.replace(/^quiz-/, ""));
}
