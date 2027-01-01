import type { QuizQuestion } from "@pageloop/quiz";
import {
  isDraftValue,
  isValidSubmission,
  type PracticeAnswer,
  type QuestionGroups,
  questionIndex,
} from "@pageloop/quiz/practice";
import type { Textbook } from "@pageloop/reader";
import {
  type CatalogInfo,
  type LibraryMaterial,
  type ReadingNote,
  scrollUnits,
} from "../state/material";
import { isPdfArea, targetKey } from "../state/pdf-area";
import type { TextRange } from "../state/text-marks";

type Progress = Pick<
  LibraryMaterial,
  "selectedSectionIndex" | "readingPosition" | "practice" | "marks" | "notes"
>;
type Value = PracticeAnswer["draft"];

function invalid(part: string): never {
  throw new Error(`学习记录中的${part}无效，请检查资料库版本和本地副本。`);
}

function isRecord(value: unknown, keys?: string[]): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    (!keys || Object.keys(value).every((key) => keys.includes(key)))
  );
}

function isIndex(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

// JSON 对象的数字键必须能按原样往返。拒绝 01、1.0 等会与正常编号冲突的别名。
function validateIndexed(value: unknown, check: (index: number, entry: unknown) => void) {
  if (!isRecord(value)) {
    invalid("记录结构");
  }
  for (const key of Object.keys(value)) {
    const index = Number(key);
    if (!isIndex(index) || String(index) !== key) {
      invalid("编号");
    }
    check(index, value[key]);
  }
}

// 清单只需结构合法。打开后用对应题型核对草稿、判分和每一轮作答。
function answerValue(value: unknown): value is Value {
  return (
    typeof value === "string" ||
    (Array.isArray(value) && value.every((part) => typeof part === "string"))
  );
}

function validDraft(question: QuizQuestion | undefined, value: unknown): value is Value {
  return question ? isDraftValue(question, value) : answerValue(value);
}

function validSubmission(
  question: QuizQuestion | undefined,
  value: unknown,
  result: unknown,
  next?: Value,
): value is Value {
  return question
    ? isValidSubmission(question, value, result, next)
    : answerValue(value) && (result === null || result === "correct" || result === "incorrect");
}

function validHistory(question: QuizQuestion | undefined, history: unknown, submitted: Value) {
  if (history === undefined) {
    return true;
  }
  if (!Array.isArray(history)) {
    return false;
  }
  let next = submitted;
  for (let index = history.length - 1; index >= 0; index--) {
    const entry: unknown = history[index];
    if (
      !isRecord(entry, ["round", "submitted", "result"]) ||
      entry.round !== index + 1 ||
      !validSubmission(question, entry.submitted, entry.result, next)
    ) {
      return false;
    }
    next = entry.submitted;
  }
  return true;
}

function isAnswer(question: QuizQuestion | undefined, value: unknown): value is PracticeAnswer {
  if (!isRecord(value, ["draft", "submitted", "result", "retrying", "history"])) {
    return false;
  }
  const { draft, submitted, result, retrying, history } = value;
  if (typeof retrying !== "boolean" || !validDraft(question, draft)) {
    return false;
  }
  if (submitted === null) {
    return result === null && !retrying && history === undefined;
  }
  return (
    (retrying || draft.length === 0) &&
    validSubmission(question, submitted, result, retrying ? draft : undefined) &&
    validHistory(question, history, submitted)
  );
}

function validatePages(raw: unknown, groups?: QuestionGroups) {
  validateIndexed(raw, (line, page) => {
    if (!line || !isIndex(page) || page < 1 || (groups && page > (groups.get(line)?.length ?? 0))) {
      invalid("节内题序");
    }
  });
}

function validateIndependent(raw: unknown, groups: QuestionGroups | undefined, linked: boolean) {
  if (!isRecord(raw, ["activeGroup", "pages"])) {
    invalid("独立练习");
  }
  const { activeGroup } = raw;
  if (
    (activeGroup === null && !linked) ||
    (activeGroup !== null &&
      (!isIndex(activeGroup) || !activeGroup || (groups && !groups.has(activeGroup))))
  ) {
    invalid("题库章节");
  }
  validatePages(raw.pages, groups);
}

function validatePractice(raw: unknown, questions: readonly QuizQuestion[] | undefined) {
  if (!isRecord(raw, ["pages", "answers", "independent"])) {
    invalid("练习");
  }
  validateIndexed(raw.answers, (number, answer) => {
    const question = questions?.[number - 1];
    if (!number || (questions && question?.number !== number) || !isAnswer(question, answer)) {
      invalid("题号或作答");
    }
  });

  const index = questions && questionIndex(questions);
  const hasIndependent = "independent" in raw;
  if (index && Boolean(index.independent.size) !== hasIndependent) {
    invalid("题库章节");
  }
  validatePages(raw.pages, index?.byLine);
  if (hasIndependent) {
    validateIndependent(raw.independent, index?.independent, !index || index.byLine.size > 0);
  }
}

function isRange(range: unknown, body: string | undefined): range is TextRange {
  return (
    isRecord(range, ["start", "end"]) &&
    isIndex(range.start) &&
    isIndex(range.end) &&
    range.start < range.end &&
    (body === undefined || range.end <= body.length)
  );
}

function isRanges(value: unknown, body: string | undefined): value is TextRange[] {
  if (!Array.isArray(value)) {
    return false;
  }
  let end = -1;
  for (const range of value) {
    if (!isRange(range, body) || range.start <= end) {
      return false;
    }
    end = range.end;
  }
  return true;
}

type Book = Textbook | CatalogInfo;

function validateMarks(value: unknown, book: Book) {
  validateIndexed(value, (index, marks) => {
    const section = "sections" in book ? book.sections[index] : undefined;
    if (
      ("sections" in book && !section) ||
      !isRecord(marks, ["highlight", "underline"]) ||
      !isRanges(marks.highlight, section?.body) ||
      !isRanges(marks.underline, section?.body)
    ) {
      invalid("标注");
    }
  });
}

function validateNote(note: unknown, book: Book): asserts note is ReadingNote {
  if (
    !isRecord(note, ["sectionIndex", "range", "content", "area"]) ||
    !isIndex(note.sectionIndex)
  ) {
    invalid("笔记位置");
  }
  const { sectionIndex, range, content, area } = note;
  const section = "sections" in book ? book.sections[sectionIndex] : undefined;
  if (
    ("sections" in book && !section) ||
    (range !== null && !isRange(range, section?.body)) ||
    typeof content !== "string" ||
    (!("area" in note) && !content.trim())
  ) {
    invalid("笔记内容或摘录位置");
  }

  if ("area" in note && (book.format !== "PDF" || range !== null || !isPdfArea(area))) {
    invalid("图片摘录位置");
  }
}

function validateNotes(value: unknown, book: Book) {
  if (!Array.isArray(value)) {
    invalid("笔记");
  }
  const positions = new Set<string>();
  for (const note of value) {
    validateNote(note, book);
    const key = `${note.sectionIndex}:${targetKey(note.area ?? note.range)}`;
    if (positions.has(key)) {
      invalid("重复笔记");
    }
    positions.add(key);
  }
}

function validatePosition(value: unknown) {
  if (!isRecord(value, ["top", "left"])) {
    invalid("节内阅读位置");
  }
  const { top, left } = value;
  if (
    !isIndex(top) ||
    !isIndex(left) ||
    top > scrollUnits ||
    left > scrollUnits ||
    !(top || left)
  ) {
    invalid("节内阅读位置");
  }
}

// 只有带独立章节进度的题库才允许存在与教材小节不匹配的题目。
export function quizModeForRestore(value: unknown) {
  return isRecord(value) && isRecord(value.practice) && "independent" in value.practice
    ? "auto"
    : "strict";
}

export function readCatalogInfo(value: unknown, hasQuiz: boolean): CatalogInfo {
  if (!isRecord(value)) {
    invalid("资料清单");
  }
  const {
    title,
    author,
    format,
    sectionTitle,
    sectionCount,
    questionCount,
    questionTypes,
    independentCount,
    currentQuestion,
  } = value;
  if (
    typeof title !== "string" ||
    !title.trim() ||
    typeof author !== "string" ||
    (format !== "TXT" && format !== "DOCX" && format !== "PDF" && format !== "EPUB") ||
    typeof sectionTitle !== "string" ||
    !isIndex(sectionCount) ||
    !sectionCount
  ) {
    invalid("教材清单");
  }
  if (
    !isIndex(questionCount) ||
    Boolean(questionCount) !== hasQuiz ||
    typeof questionTypes !== "string" ||
    Boolean(questionTypes.trim()) !== hasQuiz ||
    !isIndex(independentCount) ||
    independentCount > questionCount ||
    !isIndex(currentQuestion) ||
    currentQuestion > questionCount
  ) {
    invalid("题库清单");
  }
  return {
    title,
    author,
    format,
    sectionTitle,
    sectionCount,
    questionCount,
    questionTypes,
    independentCount,
    currentQuestion,
  };
}

// 只检查原记录。清单与打开后的资料共用不可变数据，编辑时由学习状态替换变更的部分。
export function validateProgress(
  value: unknown,
  ...source: [Textbook, readonly QuizQuestion[]] | [CatalogInfo]
): asserts value is Progress {
  const [book, questions] = source;
  if (!isRecord(value, ["selectedSectionIndex", "readingPosition", "practice", "marks", "notes"])) {
    invalid("记录结构");
  }
  validateNotes(value.notes, book);
  validatePractice(value.practice, questions);
  if ("readingPosition" in value) {
    validatePosition(value.readingPosition);
  }
  const { selectedSectionIndex } = value;
  const sectionCount = "sections" in book ? book.sections.length : book.sectionCount;
  if (!isIndex(selectedSectionIndex) || selectedSectionIndex >= sectionCount) {
    invalid("阅读位置");
  }
  validateMarks(value.marks, book);
}
