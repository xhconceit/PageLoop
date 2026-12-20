import { parseQuiz, parseStoredQuiz } from "@pageloop/quiz";
import type { Textbook } from "@pageloop/reader";
import { MAX_BACKUP_ASSET_BYTES } from "@pageloop/storage";
import type { ImportedQuiz } from "../state/material";

type QuizFile = File | { name: string; source: string };

async function decodeQuiz(file: File) {
  try {
    // 原件字节需要原样往返。只由题库解析器跳过开头的一个 BOM。
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      await file.arrayBuffer(),
    );
  } catch {
    throw new Error("无法读取题库，请确认文件为 UTF-8 编码的文本后重试。");
  }
}

function exceedsLimit(file: QuizFile) {
  if ("size" in file) {
    return file.size > MAX_BACKUP_ASSET_BYTES;
  }
  // 一个 UTF-16 码元最多对应三个 UTF-8 字节。小题库无需为测量大小再编码一次。
  const { source } = file;
  return (
    source.length > MAX_BACKUP_ASSET_BYTES / 3 && new Blob([source]).size > MAX_BACKUP_ASSET_BYTES
  );
}

function fileIssue(file: QuizFile) {
  // 旧库也要求正确的扩展名，只有后来新增的备份约束可以在日常重开时提示修正。
  if (!file.name.toLowerCase().endsWith(".json")) {
    throw new Error("请选择扩展名为 .json 的题库文件。");
  }
  if (/[\\/:\p{Cc}]/u.test(file.name)) {
    return "题库文件名不能包含路径分隔符、冒号或控制字符，请重命名后重新选择。";
  }
  if (exceedsLimit(file)) {
    return "题库文件超过 128 MiB，请拆分后再导入。";
  }
}

export async function readQuiz(
  file: QuizFile,
  book: Textbook,
  signal?: AbortSignal,
  mode: "auto" | "strict" = "auto",
): Promise<ImportedQuiz> {
  const issue = fileIssue(file);
  if (issue) {
    throw new Error(issue);
  }
  // 文件可能在首次导入后被修改或删除，复用时按快照重新匹配目标教材。
  const source = "source" in file ? file.source : await decodeQuiz(file);
  signal?.throwIfAborted();
  return { fileName: file.name, questions: parseQuiz(source, book.sections, mode), source };
}

export async function readStoredQuiz(
  file: File,
  book: Textbook,
  mode: "auto" | "strict",
): Promise<ImportedQuiz> {
  const issue = fileIssue(file);
  const source = await decodeQuiz(file);
  const result = parseStoredQuiz(source, book.sections, mode);
  return { fileName: file.name, source, ...result, ...(issue && { sourceIssue: issue }) };
}
