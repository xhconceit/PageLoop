import type { Textbook } from "@pageloop/reader";
import { useRef, useState } from "react";
import {
  formats,
  type ImportedQuiz,
  type ImportKind,
  importErrorMessage,
  readBook,
  readQuiz,
} from "./prepare-import";

type Files = Record<ImportKind, File | null>;

function classify(files: File[]) {
  const selection: Partial<Files> = {};
  for (const file of files) {
    const name = file.name.toLowerCase();
    if (name.endsWith(formats.book.extension) && !selection.book) {
      selection.book = file;
    } else if (name.endsWith(formats.quiz.extension) && !selection.quiz) {
      selection.quiz = file;
    } else {
      throw new Error("请一次最多选择一份 TXT 教材和一份 JSON 题库。");
    }
  }
  return selection;
}

// 文件和解析结果只在本次弹窗内有效，提交前不修改阅读状态。
export function useImportDraft() {
  const [files, setFiles] = useState<Files>({ book: null, quiz: null });
  const [book, setBook] = useState<Textbook | null>(null);
  const [quiz, setQuiz] = useState<ImportedQuiz | null>(null);
  const [customName, setName] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const latest = useRef(0);

  async function validate(bookFile: File, quizFile: File | null, request: number) {
    const textbook = book && bookFile === files.book ? book : await readBook(bookFile);
    if (request !== latest.current) {
      return;
    }
    setBook(textbook);
    // 更换教材时，已经选择的题库也要按新教材重新核对。
    if (quizFile) {
      const imported = await readQuiz(quizFile, textbook);
      if (request === latest.current) {
        setQuiz(imported);
      }
    }
  }

  async function select(patch: Partial<Files>) {
    const request = ++latest.current;
    const next = { ...files, ...patch };
    setFiles(next);
    setError("");
    setQuiz(null);
    if (next.book !== files.book) {
      setBook(null);
    }
    if (!next.book) {
      setPending(false);
      return;
    }

    setPending(true);
    try {
      await validate(next.book, next.quiz, request);
    } catch (cause) {
      if (request === latest.current) {
        setError(importErrorMessage(cause));
      }
    } finally {
      if (request === latest.current) {
        setPending(false);
      }
    }
  }

  function selectMultiple(list: FileList) {
    if (!list.length) {
      return;
    }
    try {
      void select(classify(Array.from(list)));
    } catch (cause) {
      setError(importErrorMessage(cause));
    }
  }

  const name = customName ?? book?.title ?? "";
  const ready = Boolean(book && (!files.quiz || quiz) && !pending && !error && name.trim());
  return { files, book, quiz, name, setName, error, pending, ready, select, selectMultiple };
}
