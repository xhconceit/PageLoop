import { bookExtensions, type Textbook } from "@pageloop/reader";
import { useEffect, useRef, useState } from "react";
import {
  type FileChoice,
  type ImportedQuiz,
  type ImportKind,
  importErrorMessage,
  readBook,
  readQuiz,
} from "./prepare-import";

type Files = { book: FileChoice<Textbook> | null; quiz: FileChoice<string> | null };
type BookTask = { file: File; controller: AbortController; result: Promise<Textbook> };
type ImportIssue = { field: ImportKind | "selection"; message: string };

function classify(files: File[]) {
  const selection: Partial<Files> = {};
  for (const file of files) {
    const name = file.name.toLowerCase();
    let kind: ImportKind;
    if (bookExtensions.some((extension) => name.endsWith(extension))) {
      kind = "book";
    } else if (name.endsWith(".json")) {
      kind = "quiz";
    } else {
      throw new Error(
        `无法使用「${file.name}」。教材支持文字版 PDF、DOCX、EPUB、TXT，题库支持 JSON。`,
      );
    }
    if (selection[kind]) {
      throw new Error(`一次只能放入一份${kind === "book" ? "教材" : "题库"}，请重新选择。`);
    }
    selection[kind] = file;
  }
  return selection;
}

// 文件和解析结果只在本次弹窗内有效，提交前不修改阅读状态。
export function useImportDraft() {
  const [files, setFiles] = useState<Files>({ book: null, quiz: null });
  const [book, setBook] = useState<Textbook | null>(null);
  const [quiz, setQuiz] = useState<ImportedQuiz | null>(null);
  const [customName, setName] = useState<string | null>(null);
  const [issue, setIssue] = useState<ImportIssue | null>(null);
  const [pending, setPending] = useState(false);
  const latest = useRef(0);
  const reading = useRef<BookTask | null>(null);
  useEffect(() => () => reading.current?.controller.abort(), []);

  function loadBook(file: FileChoice<Textbook>) {
    if ("source" in file) {
      reading.current?.controller.abort();
      reading.current = null;
      return file.source;
    }
    if (reading.current?.file === file) {
      return reading.current.result;
    }
    reading.current?.controller.abort();
    const controller = new AbortController();
    const result = readBook(file, controller.signal);
    reading.current = { file, controller, result };
    return result;
  }

  async function select(patch: Partial<Files>) {
    const request = ++latest.current;
    const next = { ...files, ...patch };
    setFiles(next);
    setIssue(null);
    setQuiz(null);
    if (next.book !== files.book) {
      setBook(null);
    }
    if (!next.book) {
      reading.current?.controller.abort();
      reading.current = null;
      setPending(false);
      return;
    }

    await validate(next.book, next.quiz, request);
  }

  async function validate(
    bookFile: FileChoice<Textbook>,
    quizFile: Files["quiz"],
    request: number,
  ) {
    setPending(true);
    let field: ImportKind = "book";
    try {
      const textbook = await loadBook(bookFile);
      if (request !== latest.current) {
        return;
      }
      setBook(textbook);
      if (quizFile) {
        field = "quiz";
        const imported = await readQuiz(quizFile, textbook);
        if (request === latest.current) {
          setQuiz(imported);
        }
      }
    } catch (cause) {
      if (request === latest.current) {
        setIssue({ field, message: importErrorMessage(cause) });
      }
    } finally {
      if (request === latest.current) {
        setPending(false);
      }
    }
  }

  function rejectFiles(message: string) {
    // 新文件未通过批量检查时，旧文件的解析结果也不应覆盖这次提示。
    latest.current++;
    reading.current?.controller.abort();
    reading.current = null;
    setPending(false);
    setIssue({ field: "selection", message });
  }

  function selectMultiple(list: ArrayLike<File>) {
    if (!list.length) {
      return;
    }
    try {
      return select(classify(Array.from(list)));
    } catch (cause) {
      rejectFiles(importErrorMessage(cause));
    }
  }

  const name = customName ?? book?.title ?? "";
  const ready = Boolean(book && (!files.quiz || quiz) && !pending && !issue);
  return {
    files,
    book,
    quiz,
    name,
    setName,
    error: issue?.message ?? "",
    errorField: issue?.field,
    pending,
    ready,
    select,
    selectMultiple,
    rejectFiles,
  };
}
