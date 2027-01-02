import { parseBookFile, type Textbook } from "@pageloop/reader";
import { useRef, useState } from "react";
import type { ImportedQuiz } from "../../data/state/material";
import { readQuiz } from "../../shared/materials/read-quiz";
import {
  classifyFiles,
  type FileChoice,
  type ImportFiles,
  type ImportKind,
  importErrorMessage,
} from "./prepare-import";
import { useImportTask } from "./use-import-task";

async function readSelectedQuiz(file: FileChoice<string>, book: Textbook, signal: AbortSignal) {
  const input = "load" in file ? { name: file.name, source: await file.load() } : file;
  signal.throwIfAborted();
  return readQuiz(input, book, signal);
}

type BookTask = { file: FileChoice<Textbook>; signal: AbortSignal; result: Promise<Textbook> };
type ImportIssue = { field: ImportKind | "selection"; message: string };

type Validation =
  | { status: "waiting"; book: null; quiz: null }
  | { status: "pending"; book: Textbook | null; quiz: null }
  | { status: "ready"; book: Textbook; quiz: ImportedQuiz | null }
  | { status: "error"; book: Textbook | null; quiz: ImportedQuiz | null; issue: ImportIssue };

// 补选题库时复用同一份正在读取或已就绪的教材，更换教材和关闭弹窗时取消。
function useBookReader(open: boolean) {
  const reading = useRef<BookTask | null>(null);
  const task = useImportTask(open);

  function clear() {
    task.cancel();
    reading.current = null;
  }

  function load(file: FileChoice<Textbook>) {
    if ("source" in file) {
      clear();
      return file.source;
    }
    if (reading.current?.file === file && !reading.current.signal.aborted) {
      return reading.current.result;
    }
    const signal = task.start();
    const result = "load" in file ? file.load() : parseBookFile(file, signal);
    reading.current = { file, signal, result };
    return result;
  }

  return { load, clear };
}

// 文件和解析结果只在本次弹窗内有效，提交前不修改阅读状态。
export function useImportDraft(open = true) {
  const [files, setFiles] = useState<ImportFiles>({ book: null, quiz: null });
  const [customName, setName] = useState<string | null>(null);
  const [validation, setValidation] = useState<Validation>({
    status: "waiting",
    book: null,
    quiz: null,
  });
  const reader = useBookReader(open);
  const task = useImportTask(open);

  async function select(patch: Partial<ImportFiles>) {
    if (!open) {
      return;
    }
    const next = { ...files, ...patch };
    setFiles(next);
    if (!next.book) {
      task.cancel();
      reader.clear();
      setValidation({ status: "waiting", book: null, quiz: null });
      return;
    }

    setValidation({
      status: "pending",
      book: next.book === files.book ? validation.book : null,
      quiz: null,
    });
    await validate(next.book, next.quiz, task.start());
  }

  async function validate(
    bookFile: FileChoice<Textbook>,
    quizFile: ImportFiles["quiz"],
    signal: AbortSignal,
  ) {
    let book: Textbook | null = null;
    try {
      book = await reader.load(bookFile);
      signal.throwIfAborted();
      let quiz: ImportedQuiz | null = null;
      if (quizFile) {
        setValidation({ status: "pending", book, quiz: null });
        quiz = await readSelectedQuiz(quizFile, book, signal);
        signal.throwIfAborted();
      }
      setValidation({ status: "ready", book, quiz });
    } catch (cause) {
      if (signal.aborted) {
        return;
      }
      if (!book) {
        reader.clear();
      }
      setValidation({
        status: "error",
        book,
        quiz: null,
        issue: { field: book ? "quiz" : "book", message: importErrorMessage(cause) },
      });
    }
  }

  function rejectFiles(message: string) {
    task.cancel();
    reader.clear();
    setValidation((previous) => ({
      status: "error",
      book: previous.book,
      quiz: previous.quiz,
      issue: { field: "selection", message },
    }));
  }

  function selectMultiple(list: ArrayLike<File>) {
    if (!list.length) {
      return;
    }
    try {
      return select(classifyFiles(Array.from(list)));
    } catch (cause) {
      rejectFiles(importErrorMessage(cause));
    }
  }

  const issue = validation.status === "error" ? validation.issue : undefined;
  return {
    files,
    book: validation.book,
    quiz: validation.quiz,
    name: customName ?? validation.book?.title ?? "",
    setName,
    error: issue?.message ?? "",
    errorField: issue?.field,
    pending: validation.status === "pending",
    ready: validation.status === "ready",
    select,
    selectMultiple,
    rejectFiles,
  };
}
