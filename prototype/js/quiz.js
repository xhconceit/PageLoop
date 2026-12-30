// 和正式题库一样，先检查 JSON.parse 会吞掉的重复键，再按题型校验。
function stringEnd(text, start) {
  let i = start + 1;
  while (i < text.length && text[i] !== '"') {
    i += text[i] === "\\" ? 2 : 1;
  }
  return i;
}

function inspectKey(keys, raw, label) {
  if (!keys) {
    throw new SyntaxError();
  }
  const name = JSON.parse(raw);
  if (keys.has(name)) {
    throw new Error(`${label}中有重复字段「${name}」。`);
  }
  if (/[\uD800-\uDFFF]/u.test(name)) {
    throw new SyntaxError();
  }
  keys.add(name);
}

function inspectStructure(text, label, itemLimit) {
  const stack = [];
  let items = 0;
  let key;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    switch (ch) {
      case '"': {
        const start = i;
        i = stringEnd(text, i);
        key = text.slice(start, i + 1);
        break;
      }
      case ":":
        inspectKey(stack.at(-1), key, label);
        break;
      case "{":
      case "[":
        stack.push(ch === "{" ? new Set() : null);
        items++;
        break;
      case "}":
      case "]":
        stack.pop();
        break;
      case ",":
        items++;
        break;
    }
    if (stack.length > 32 || items > itemLimit) {
      throw new Error(`${label}的结构过大或嵌套过深。`);
    }
  }
}

export function parseCheckedJson(source, label, itemLimit = Infinity) {
  const text = source.replace(/^\uFEFF/, "");
  try {
    inspectStructure(text, label, itemLimit);
    const parsed = JSON.parse(text);
    if (!isRecord(parsed)) {
      throw new Error(`${label} JSON 最外层须是对象。`);
    }
    return Object.fromEntries(Object.entries(parsed));
  } catch (err) {
    if (err instanceof SyntaxError) {
      throw new Error(`${label} JSON 格式有误，请检查括号、引号和逗号。`);
    }
    throw err;
  }
}

export const isRecord = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
export const isText = (value) => typeof value === "string" && value.trim().length > 0;
const textList = (value) => Array.isArray(value) && value.length > 0 && value.every(isText);
const fields = new Set([
  "section",
  "prompt",
  "type",
  "quote",
  "answer",
  "options",
  "labels",
  "referenceAnswer",
  "explanation",
]);

export function readQuestion(item, index, stored = false) {
  const number = index + 1;
  function check(ok, message) {
    if (!ok) {
      throw new Error(`第 ${number} 题：${message}。`);
    }
  }
  check(isRecord(item), "格式无效");
  if (stored) {
    check(item.number === number, "题号与顺序不符");
  }
  for (const key of Object.keys(item)) {
    check(fields.has(key) || (stored && key === "number"), `字段「${key}」不受支持`);
  }
  check(isText(item.section), "字段 section 应填写非空字符串");
  check(isText(item.prompt), "字段 prompt 应填写非空字符串");
  const { type = "short_answer" } = item;
  const q = { number, section: item.section, type, prompt: item.prompt };
  readFeedback(item, q, check, stored);
  readAnswer(item, q, check, stored);
  checkFields(item, q, check, stored);
  return q;
}

function readFeedback(item, q, check, stored) {
  for (const field of ["quote", "referenceAnswer", "explanation"]) {
    // 老原型用空字符串和 null 表示可选字段缺省。
    if (item[field] === undefined || (stored && item[field] === "")) {
      continue;
    }
    check(isText(item[field]), `${field} 须为非空文字`);
    q[field] = item[field];
  }
}

function readAnswer(item, q, check, stored) {
  const { options, labels, answer } = item;
  const { type } = q;
  if (type === "short_answer" || type === "essay") {
    check(isText(q.referenceAnswer), "字段 referenceAnswer 应填写非空字符串");
  } else if (type === "single_choice" || type === "multiple_choice") {
    check(
      isRecord(options) &&
        Object.keys(options).length >= 2 &&
        Object.entries(options).every(([key, value]) => isText(key) && isText(value)),
      "options 至少需要两个有编号和内容的选项",
    );
    const keys = type === "single_choice" ? [answer] : answer;
    check(
      textList(keys) &&
        new Set(keys).size === keys.length &&
        keys.every((key) => Object.hasOwn(options, key)),
      "answer 须使用已有且不重复的选项编号",
    );
    q.options = options;
    q.answer = answer;
  } else if (type === "fill_blank") {
    readBlanks(q, check, answer, labels, stored);
  } else {
    check(false, "type 不受支持");
  }
}

function readBlanks(q, check, answer, labels, stored) {
  check(Array.isArray(answer) && answer.length > 0, "answer 须为非空数组，每空填写一项");
  q.answer = answer.map((entry, i) => {
    const choices = typeof entry === "string" ? [entry] : entry;
    check(
      textList(choices) && choices.every((value) => !/[\r\n]/.test(value.trim())),
      `第 ${i + 1} 空须填写非空单行答案`,
    );
    return choices;
  });
  if (labels !== undefined && !(stored && labels === null)) {
    check(textList(labels) && labels.length === answer.length, "labels 须与空位逐一对应");
    q.labels = labels;
  }
}

function checkFields(item, q, check, stored) {
  for (const key of ["options", "answer", "labels"]) {
    if (item[key] !== undefined && !(stored && item[key] === null)) {
      check(key in q, `题型不支持 ${key} 字段`);
    }
  }
}

export const validQuizFileName = (name) =>
  isText(name) && /\.json$/i.test(name) && !/[\\/:\p{Cc}]/u.test(name);

export async function readQuizText(file) {
  if (file.size > 128 * 1024 * 1024) {
    throw new Error("题库文件不能超过 128 MiB。");
  }
  let bytes;
  try {
    bytes = await file.arrayBuffer();
  } catch {
    throw new Error("无法读取题库，请重新选择文件。");
  }
  try {
    // 保留开头的 BOM，交给 parseCheckedJson 统一去掉一次。
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Error("题库须使用 UTF-8 编码，请转换后重新选择。");
  }
}

export function parseQuizJson(rawJson, fileName) {
  try {
    if (fileName != null && !validQuizFileName(fileName)) {
      throw new Error("题库文件名须以 .json 结尾，且不能包含斜杠、反斜杠、冒号或控制字符。");
    }
    if (!isText(rawJson)) {
      throw new Error("题库文件为空，请选择包含题目的 JSON 文件。");
    }
    // 单份题库的结构限制不适用于由多个教材、题库和历史回退点组成的整库。
    const parsed = parseCheckedJson(rawJson, "题库", 131072);
    if (!isRecord(parsed) || !Array.isArray(parsed.questions)) {
      throw new Error("题库最外层应是一个对象，且包含 questions 数组。");
    }
    if (!parsed.questions.length) {
      throw new Error("题库中没有题目，请在 questions 数组中至少填写一道题。");
    }
    if (Object.keys(parsed).length !== 1) {
      throw new Error("题库 JSON 最外层只能包含 questions 数组。");
    }
    return { questions: parsed.questions.map((q, i) => readQuestion(q, i)), error: null };
  } catch (err) {
    return { questions: [], error: err.message };
  }
}

function questionContent(question, index) {
  const normalized = readQuestion(question, index, true);
  if (normalized.options) {
    const options = normalized.options;
    normalized.options = Object.keys(options).sort().map((key) => [key, options[key]]);
  }
  if (normalized.type === "multiple_choice") {
    normalized.answer = [...normalized.answer].sort();
  }
  return JSON.stringify(normalized);
}

// 文件名与 JSON 字段顺序不影响题库内容。题目顺序决定题号，须逐题对应。
export function sameQuizContent(left, right) {
  return (
    left.length === right.length &&
    left.every((question, i) => questionContent(question, i) === questionContent(right[i], i))
  );
}

export function isSameQuiz(material, questions, fileName) {
  return (
    (material.quizFileName === fileName || Boolean(material.sourceIssue)) &&
    sameQuizContent(material.questions, questions)
  );
}

export function gradeObjectiveAnswer(question, value) {
  if (question.type === "single_choice") {
    return { correct: value === question.answer, blankResults: null };
  }
  if (question.type === "multiple_choice") {
    const expected = new Set(question.answer);
    const correct =
      Array.isArray(value) &&
      value.length === expected.size &&
      value.every((key) => expected.delete(key));
    return { correct, blankResults: null };
  }
  if (question.type === "fill_blank") {
    const inputs = Array.isArray(value) ? value : [];
    const blankResults = question.answer.map((entry, idx) => {
      const actual = (inputs[idx] || "").trim();
      const choices = Array.isArray(entry) ? entry : [entry];
      return choices.some((candidate) => candidate.trim() === actual);
    });
    return {
      correct: blankResults.every(Boolean) && inputs.length === blankResults.length,
      blankResults,
    };
  }
  return { correct: null, blankResults: null };
}

export function validAnswerValue(q, value, draft = false) {
  switch (q.type) {
    case "single_choice":
      // 重答中可以尚未选择。正式版保存为空数组，读取时映射为空字符串。
      return (
        typeof value === "string" && ((draft && value === "") || Object.hasOwn(q.options, value))
      );
    case "multiple_choice":
      return (
        Array.isArray(value) &&
        (draft || value.length > 0) &&
        new Set(value).size === value.length &&
        value.every((key) => isText(key) && Object.hasOwn(q.options, key))
      );
    case "fill_blank":
      return (
        Array.isArray(value) &&
        value.length === q.answer.length &&
        value.every((entry) => typeof entry === "string" && (draft || isText(entry)))
      );
    default:
      return draft ? typeof value === "string" : isText(value);
  }
}

function validAttempt(q, value, result) {
  if (!validAnswerValue(q, value)) {
    return false;
  }
  const { correct } = gradeObjectiveAnswer(q, value);
  if (correct === null) {
    return ["pending_eval", "wrong", "correct"].includes(result);
  }
  return result === (correct ? "correct" : "wrong");
}

export const SKIPPED_ANSWER = "未作答";

function buildBlankSegments(prompt, matches) {
  const segments = [];
  let cursor = 0;
  for (const match of matches) {
    if (match.start > cursor) {
      segments.push({ type: "text", text: prompt.slice(cursor, match.start) });
    }
    segments.push({ type: "blank", index: match.index });
    cursor = match.end;
  }
  if (cursor < prompt.length) {
    segments.push({ type: "text", text: prompt.slice(cursor) });
  }
  return segments;
}

export function parseInlineBlanks(prompt, count) {
  if (!isText(prompt) || !Number.isSafeInteger(count) || count <= 0) {
    return null;
  }
  const numbered = [...prompt.matchAll(/[（(]\s*(\d+)\s*[)）]/gu)];
  if (numbered.length === count && numbered.every((m, i) => Number(m[1]) === i + 1)) {
    return buildBlankSegments(
      prompt,
      numbered.map((m, i) => ({ start: m.index, end: m.index + m[0].length, index: i })),
    );
  }
  const empty = [...prompt.matchAll(/[（(]\s*[)）]|[_＿]{2,}/gu)];
  if (empty.length === count) {
    return buildBlankSegments(
      prompt,
      empty.map((m, i) => ({ start: m.index, end: m.index + m[0].length, index: i })),
    );
  }
  return null;
}

export function isSkippedAnswer(record) {
  return (
    record?.skipped === true ||
    (record?.skipped === undefined &&
      record?.submitted === SKIPPED_ANSWER &&
      record?.result === "wrong")
  );
}

export function validRecord(q, record) {
  if (
    !isRecord(record) ||
    typeof record.retrying !== "boolean" ||
    (record.skipped !== undefined && typeof record.skipped !== "boolean") ||
    !validAnswerValue(q, record.draft, true) ||
    !Array.isArray(record.history)
  ) {
    return false;
  }
  if (
    !record.history.every(
      (attempt, i, list) =>
        isRecord(attempt) &&
        typeof attempt.time === "string" &&
        Number.isSafeInteger(attempt.round) &&
        attempt.round > 0 &&
        (i === 0 || attempt.round < list[i - 1].round) &&
        validAttempt(q, attempt.value, attempt.result),
    )
  ) {
    return false;
  }
  if (record.submitted === null) {
    return (
      !record.retrying &&
      !record.skipped &&
      record.result === null &&
      record.history.length === 0 &&
      record.lockedBlanks == null &&
      record.blankResults == null
    );
  }
  if (!validAttempt(q, record.submitted, record.result)) {
    return false;
  }
  const { blankResults } = gradeObjectiveAnswer(q, record.submitted);
  if (JSON.stringify(blankResults) !== JSON.stringify(record.blankResults ?? null)) {
    return false;
  }
  const locked =
    record.retrying && record.result === "wrong" && blankResults?.some(Boolean)
      ? blankResults
      : null;
  return (
    JSON.stringify(locked) === JSON.stringify(record.lockedBlanks ?? null) &&
    (!locked || locked.every((fixed, i) => !fixed || record.draft[i] === record.submitted[i]))
  );
}
