import type { QuizQuestion } from "@pageloop/quiz";
import type { Textbook } from "@pageloop/reader";
import {
  canSubmit,
  checkBlanks,
  type PracticeAnswer,
  type PracticeSession,
  updateAnswer,
} from "../practice/practice-session";
import { isPdfArea, targetKey } from "./pdf-area";
import type { LibraryMaterial, ReadingNote } from "./reader-store";
import type { TextMarks, TextRange } from "./text-marks";

type Progress = Pick<LibraryMaterial, "selectedSectionIndex" | "practice" | "marks" | "notes">;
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
function indexed<T>(value: unknown, read: (index: number, entry: unknown) => T): Record<number, T> {
  if (!isRecord(value)) {
    invalid("记录结构");
  }
  const result: Record<number, T> = {};
  for (const [key, entry] of Object.entries(value)) {
    const index = Number(key);
    if (!isIndex(index) || String(index) !== key) {
      invalid("编号");
    }
    result[index] = read(index, entry);
  }
  return result;
}

function isDraft(question: QuizQuestion, value: unknown): value is Value {
  if (!("answer" in question)) {
    return typeof value === "string";
  }
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    return false;
  }
  if (!value.length) {
    return true;
  }
  if (question.type === "fill_blank") {
    return value.length === question.answer.length;
  }
  return canSubmit(question, value);
}

function isSubmission(
  question: QuizQuestion,
  submitted: unknown,
  result: unknown,
  next?: Value,
): submitted is Value {
  if (!isDraft(question, submitted) || !canSubmit(question, submitted)) {
    return false;
  }
  if (!("answer" in question)) {
    return result === null || result === "correct" || result === "incorrect";
  }
  // 对照本题的提交结果验证历史判分，避免保存另一套判分规则。
  const answer = { draft: submitted, submitted: null, result: null, retrying: false };
  if (updateAnswer(question, answer, { type: "submit" })?.result !== result) {
    return false;
  }
  // 下一轮可以是已提交的作答，也可以是尚未提交的重答草稿。
  if (question.type === "fill_blank" && Array.isArray(submitted) && next !== undefined) {
    return (
      next.length === question.answer.length &&
      (result === "correct" ||
        checkBlanks(question, submitted).every((locked, i) => !locked || submitted[i] === next[i]))
    );
  }
  return true;
}

function validHistory(question: QuizQuestion, history: unknown, submitted: Value) {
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
      !isSubmission(question, entry.submitted, entry.result, next)
    ) {
      return false;
    }
    next = entry.submitted;
  }
  return true;
}

function isAnswer(question: QuizQuestion, value: unknown): value is PracticeAnswer {
  if (!isRecord(value, ["draft", "submitted", "result", "retrying", "history"])) {
    return false;
  }
  const { draft, submitted, result, retrying, history } = value;
  if (typeof retrying !== "boolean" || !isDraft(question, draft)) {
    return false;
  }
  if (submitted === null) {
    return result === null && !retrying && history === undefined;
  }
  return (
    (retrying || draft.length === 0) &&
    isSubmission(question, submitted, result, retrying ? draft : undefined) &&
    validHistory(question, history, submitted)
  );
}

function readPages(raw: unknown, counts: Map<number, number>) {
  return indexed(raw, (line, page) => {
    if (!isIndex(page) || page < 1 || page > (counts.get(line) ?? 0)) {
      invalid("节内题序");
    }
    return page;
  });
}

function readIndependent(raw: unknown, groups: Map<number, number>, linked: boolean) {
  if (!isRecord(raw, ["activeGroup", "pages"])) {
    invalid("独立练习");
  }
  const { activeGroup } = raw;
  if (
    (activeGroup === null && !linked) ||
    (activeGroup !== null && (!isIndex(activeGroup) || !groups.has(activeGroup)))
  ) {
    invalid("题库章节");
  }
  return { activeGroup, pages: readPages(raw.pages, groups) };
}

function readPractice(raw: unknown, questions: QuizQuestion[]): PracticeSession {
  if (!isRecord(raw, ["pages", "answers", "independent"])) {
    invalid("练习");
  }
  const lines = new Map<number, number>();
  const groups = new Map<number, number>();
  for (const question of questions) {
    const counts = question.sectionStartLine === null ? groups : lines;
    const key = question.sectionStartLine ?? question.groupNumber;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const hasGroups = groups.size > 0;
  if (hasGroups !== "independent" in raw) {
    invalid("题库章节");
  }
  const pages = readPages(raw.pages, lines);
  const answers = indexed(raw.answers, (number, answer) => {
    const question = questions[number - 1];
    if (!question || question.number !== number || !isAnswer(question, answer)) {
      invalid("题号或作答");
    }
    return answer;
  });
  if (hasGroups) {
    return {
      pages,
      answers,
      independent: readIndependent(raw.independent, groups, lines.size > 0),
    };
  }
  return { pages, answers };
}

function isRange(range: unknown, body: string): range is TextRange {
  return (
    isRecord(range, ["start", "end"]) &&
    isIndex(range.start) &&
    isIndex(range.end) &&
    range.start < range.end &&
    range.end <= body.length
  );
}

function isRanges(value: unknown, body: string): value is TextRange[] {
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

function readMarks(value: unknown, book: Textbook) {
  return indexed<TextMarks>(value, (index, marks) => {
    const section = book.sections[index];
    if (
      !section ||
      !isRecord(marks, ["highlight", "underline"]) ||
      !isRanges(marks.highlight, section.body) ||
      !isRanges(marks.underline, section.body)
    ) {
      invalid("标注");
    }
    return { highlight: marks.highlight, underline: marks.underline };
  });
}

function readNote(note: unknown, book: Textbook): ReadingNote {
  if (
    !isRecord(note, ["sectionIndex", "range", "content", "area"]) ||
    !isIndex(note.sectionIndex)
  ) {
    invalid("笔记位置");
  }
  const { sectionIndex, range, content, area } = note;
  const section = book.sections[sectionIndex];
  if (
    !section ||
    (range !== null && !isRange(range, section.body)) ||
    typeof content !== "string" ||
    (!("area" in note) && !content.trim())
  ) {
    invalid("笔记内容或摘录位置");
  }

  if ("area" in note) {
    if (book.format !== "PDF" || range !== null || !isPdfArea(area)) {
      invalid("图片摘录位置");
    }
    return { sectionIndex, range: null, area, content };
  }
  return { sectionIndex, range, content };
}

function readNotes(value: unknown, book: Textbook): ReadingNote[] {
  if (!Array.isArray(value)) {
    invalid("笔记");
  }
  const positions = new Set<string>();
  return value.map((note: unknown) => {
    const result = readNote(note, book);
    const key = `${result.sectionIndex}:${targetKey(result.area ?? result.range)}`;
    if (positions.has(key)) {
      invalid("重复笔记");
    }
    positions.add(key);
    return result;
  });
}

export function progressVersion(notes: ReadingNote[], practice: PracticeSession) {
  if (practice.independent) {
    return 3;
  }
  return notes.some((note) => note.area) ? 2 : 1;
}

// 旧记录的题库在导入时已全部匹配，恢复时仍须拒绝错配的教材原件。
export function quizModeForRestore(value: unknown) {
  return isRecord(value) && value.version === 3 ? "auto" : "strict";
}

export function readProgress(value: unknown, book: Textbook, questions: QuizQuestion[]): Progress {
  if (
    !isRecord(value, ["version", "selectedSectionIndex", "practice", "marks", "notes"]) ||
    (value.version !== 1 && value.version !== 2 && value.version !== 3)
  ) {
    invalid("版本");
  }
  const notes = readNotes(value.notes, book);
  const practice = readPractice(value.practice, questions);
  if (value.version !== progressVersion(notes, practice)) {
    invalid("版本");
  }
  const { selectedSectionIndex } = value;
  if (!isIndex(selectedSectionIndex) || !book.sections[selectedSectionIndex]) {
    invalid("阅读位置");
  }
  return {
    selectedSectionIndex,
    practice,
    marks: readMarks(value.marks, book),
    notes,
  };
}
