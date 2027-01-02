import { createBookParser } from "@pageloop/reader";
import type { StoredFile, StoredMaterial } from "@pageloop/storage";
import { catalogInfo } from "../../shared/materials/material-label";
import { readQuiz } from "../../shared/materials/read-quiz";
import { type ImportedQuiz, type LibraryMaterial, sameQuestions } from "../state/material";
import { quizModeForRestore, validateProgress } from "./material-progress";

const noQuestions = [] as const;

type Previous = { material: LibraryMaterial; record: StoredMaterial };
type Asset = (bytes: Blob) => Promise<string>;

async function saveQuiz(
  quiz: ImportedQuiz,
  book: LibraryMaterial["book"],
  mode: "auto" | "strict",
  asset: Asset,
) {
  if (!quiz.source) {
    throw new Error("题库源文件缺失，请重新选择题库后保存。");
  }
  const { questions } = await readQuiz(
    { name: quiz.fileName, source: quiz.source },
    book,
    undefined,
    mode,
  );
  if (!sameQuestions(questions, quiz.questions)) {
    throw new Error("题库原文与当前题目不一致，请重新选择题库后保存。");
  }
  return asset(new Blob([quiz.source], { type: "application/json" }));
}

export async function encodeMaterial(
  material: LibraryMaterial,
  asset: Asset,
  previous?: Previous,
): Promise<StoredMaterial> {
  const {
    id,
    book,
    bookFileName,
    materialName,
    quiz,
    selectedSectionIndex,
    readingPosition,
    marks,
    notes,
    practice,
  } = material;
  if (!book.originalFile) {
    throw new Error("教材原件缺失，请重新导入教材。");
  }
  // 与恢复使用同一套校验，避免用下次启动无法读取的记录替换有效版本。
  const progress = {
    selectedSectionIndex,
    ...(readingPosition && { readingPosition }),
    practice,
    marks,
    notes,
  };
  validateProgress(progress, book, quiz?.questions ?? noQuestions);
  // 阅读、作答和写笔记不会更改原件。恢复后直接复用已校验的摘要，避免重新读取整个文件。
  const saved = previous?.material.id === id && previous.record.id === id ? previous : undefined;
  let savedQuiz: StoredFile | null = null;
  if (quiz) {
    const digest =
      saved?.material.quiz === quiz && saved.material.book === book && saved.record.quiz
        ? saved.record.quiz.digest
        : await saveQuiz(quiz, book, quizModeForRestore(progress), asset);
    savedQuiz = { fileName: quiz.fileName, digest };
  }
  const bookDigest =
    saved?.material.book === book ? saved.record.book.digest : await asset(book.originalFile);
  return {
    id,
    materialName,
    book: { fileName: bookFileName, digest: bookDigest },
    quiz: savedQuiz,
    info: catalogInfo(material),
    progress,
  };
}

export async function restoreMaterial(
  record: StoredMaterial,
  readAsset: (digest: string) => Promise<Uint8Array<ArrayBuffer>>,
  readBook = createBookParser(() => readAsset(record.book.digest)),
  signal?: AbortSignal,
): Promise<LibraryMaterial> {
  const book = await readBook(record.book.fileName);
  let quiz: ImportedQuiz | null = null;
  if (record.quiz) {
    signal?.throwIfAborted();
    const file = { name: record.quiz.fileName, bytes: await readAsset(record.quiz.digest) };
    quiz = await readQuiz(file, book, signal, quizModeForRestore(record.progress));
  }
  const { progress } = record;
  validateProgress(progress, book, quiz?.questions ?? noQuestions);
  return {
    id: record.id,
    materialName: record.materialName,
    bookFileName: record.book.fileName,
    book,
    quiz,
    ...progress,
  };
}
