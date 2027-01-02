import { parseQuiz } from "@pageloop/quiz";
import type { Textbook } from "@pageloop/reader";
import type { ImportedQuiz } from "../../data/state/material";

const MAX_QUIZ_BYTES = 128 * 1024 ** 2;

type QuizFile = File | { name: string; bytes: Uint8Array<ArrayBuffer> };
type QuizInput = QuizFile | { name: string; source: string };

export async function decodeQuiz(file: QuizFile) {
  validateFile(file);
  try {
    // 原件字节需要原样往返。只由题库解析器跳过开头的一个 BOM。
    const bytes = "size" in file ? await file.arrayBuffer() : file.bytes;
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Error("无法读取题库，请确认文件为 UTF-8 编码的文本后重试。");
  }
}

function exceedsLimit(file: QuizInput) {
  if ("size" in file) {
    return file.size > MAX_QUIZ_BYTES;
  }
  if ("bytes" in file) {
    return file.bytes.byteLength > MAX_QUIZ_BYTES;
  }
  // 一个 UTF-16 码元最多对应三个 UTF-8 字节。小题库无需为测量大小再编码一次。
  const { source } = file;
  return source.length > MAX_QUIZ_BYTES / 3 && new Blob([source]).size > MAX_QUIZ_BYTES;
}

function validateFile(file: QuizInput) {
  if (!file.name.toLowerCase().endsWith(".json")) {
    throw new Error("请选择扩展名为 .json 的题库文件。");
  }
  if (/[\\/:\p{Cc}]/u.test(file.name)) {
    throw new Error("题库文件名不能包含路径分隔符、冒号或控制字符，请重命名后重新选择。");
  }
  if (exceedsLimit(file)) {
    throw new Error("题库文件超过 128 MiB，请拆分后再导入。");
  }
}

export async function readQuiz(
  file: QuizInput,
  book: Textbook,
  signal?: AbortSignal,
  mode: "auto" | "strict" = "auto",
): Promise<ImportedQuiz> {
  if ("source" in file) {
    validateFile(file);
  }
  // 文件可能在首次导入后被修改或删除，复用时按快照重新匹配目标教材。
  const source = "source" in file ? file.source : await decodeQuiz(file);
  signal?.throwIfAborted();
  return { fileName: file.name, questions: parseQuiz(source, book.sections, mode), source };
}
