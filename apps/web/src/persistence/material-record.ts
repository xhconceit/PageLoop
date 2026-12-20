import { type createBookParser, parseBookFile } from "@pageloop/reader";
import type { StoredFile, StoredMaterial } from "@pageloop/storage";
import { readQuiz, readStoredQuiz } from "../materials/read-quiz";
import { type ImportedQuiz, type LibraryMaterial, sameQuestions } from "../state/material";
import { progressVersion, quizModeForRestore, readProgress } from "./material-progress";

type Previous = { material: LibraryMaterial; record: StoredMaterial };
type Asset = (bytes: Blob) => Promise<string>;

// 多笔保存可能共用同一份题库。只在首次写入时编码源文本，题库被替换后即可回收。
const quizFiles = new WeakMap<ImportedQuiz, Blob>();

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
  let file = quizFiles.get(quiz);
  if (!file) {
    file = new Blob([quiz.source], { type: "application/json" });
    quizFiles.set(quiz, file);
  }
  return asset(file);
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
    version: progressVersion(notes, practice, readingPosition),
    selectedSectionIndex,
    ...(readingPosition && { readingPosition }),
    practice,
    marks,
    notes,
  };
  readProgress(progress, book, quiz?.questions ?? []);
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
    progress,
  };
}

export type BackupRead = { purpose: "backup"; signal: AbortSignal };
type StartupRead = { purpose: "startup"; parseBook: ReturnType<typeof createBookParser> };

export async function restoreMaterial(
  record: StoredMaterial,
  readAsset: (digest: string) => Promise<Uint8Array<ArrayBuffer>>,
  options?: BackupRead | StartupRead,
): Promise<LibraryMaterial> {
  async function readFile(file: StoredFile) {
    return new File([await readAsset(file.digest)], file.fileName);
  }

  const signal = options?.purpose === "backup" ? options.signal : undefined;
  const { fileName, digest } = record.book;
  const book =
    options?.purpose === "startup"
      ? await options.parseBook(fileName, digest, await readAsset(digest))
      : await parseBookFile(await readFile(record.book), signal, options);
  let quiz: ImportedQuiz | null = null;
  if (record.quiz) {
    const file = await readFile(record.quiz);
    const mode = quizModeForRestore(record.progress);
    quiz =
      options?.purpose === "backup"
        ? await readQuiz(file, book, signal, mode)
        : await readStoredQuiz(file, book, mode);
  }
  signal?.throwIfAborted();
  const progress = readProgress(record.progress, book, quiz?.questions ?? []);
  return {
    id: record.id,
    materialName: record.materialName,
    bookFileName: record.book.fileName,
    book,
    quiz,
    ...progress,
  };
}
