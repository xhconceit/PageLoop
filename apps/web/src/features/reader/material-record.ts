import type { StoredFile, StoredMaterial } from "@pageloop/storage";
import { type ImportedQuiz, readBook, readQuiz } from "../import/prepare-import";
import { progressVersion, quizModeForRestore, readProgress } from "./material-progress";
import type { LibraryMaterial } from "./reader-store";

type Previous = { material: LibraryMaterial; record: StoredMaterial };
type Asset = (bytes: Blob) => Promise<string>;

// 多笔保存可能共用同一份题库。只在首次写入时编码源文本，题库被替换后即可回收。
const quizFiles = new WeakMap<ImportedQuiz, Blob>();

function quizFile(quiz: ImportedQuiz) {
  const saved = quizFiles.get(quiz);
  if (saved) {
    return saved;
  }
  if (!quiz.source) {
    throw new Error("题库源文件缺失，请重新选择题库后保存。");
  }
  const file = new Blob([quiz.source], { type: "application/json" });
  quizFiles.set(quiz, file);
  return file;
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
    marks,
    notes,
    practice,
  } = material;
  if (!book.originalFile) {
    throw new Error("教材原件缺失，请重新导入教材。");
  }
  // 与恢复使用同一套校验，避免用下次启动无法读取的记录替换有效版本。
  const progress = {
    version: progressVersion(notes, practice),
    selectedSectionIndex,
    practice,
    marks,
    notes,
  };
  readProgress(progress, book, quiz?.questions ?? []);
  // 阅读、作答和写笔记不会更改原件。恢复后直接复用已校验的摘要，避免重新读取整个文件。
  const saved = previous?.material.id === id && previous.record.id === id ? previous : undefined;
  const bookDigest =
    saved?.material.book === book ? saved.record.book.digest : await asset(book.originalFile);
  let savedQuiz: StoredFile | null = null;
  if (quiz) {
    const digest =
      saved?.material.quiz === quiz && saved.record.quiz
        ? saved.record.quiz.digest
        : await asset(quizFile(quiz));
    savedQuiz = { fileName: quiz.fileName, digest };
  }
  return {
    id,
    materialName,
    book: { fileName: bookFileName, digest: bookDigest },
    quiz: savedQuiz,
    progress,
  };
}

export type BackupRead = { purpose: "backup"; signal: AbortSignal };

export async function restoreMaterial(
  record: StoredMaterial,
  readAsset: (digest: string) => Promise<Uint8Array<ArrayBuffer>>,
  options?: BackupRead,
): Promise<LibraryMaterial> {
  async function readFile({ fileName, digest }: StoredFile) {
    return new File([await readAsset(digest)], fileName);
  }

  const signal = options?.signal;
  const book = await readBook(await readFile(record.book), signal, options);
  const quiz = record.quiz
    ? await readQuiz(await readFile(record.quiz), book, signal, quizModeForRestore(record.progress))
    : null;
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
