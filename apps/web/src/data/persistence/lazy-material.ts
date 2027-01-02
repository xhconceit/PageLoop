import { parseBookFile, type Textbook } from "@pageloop/reader";
import type { LibrarySource, StoredMaterial } from "@pageloop/storage";
import { catalogInfo } from "../../shared/materials/material-label";
import { decodeQuiz, readQuiz } from "../../shared/materials/read-quiz";
import type { LibraryItem, LibraryMaterial, UnopenedMaterial } from "../state/material";
import { quizModeForRestore, readCatalogInfo, validateProgress } from "./material-progress";
import { restoreMaterial } from "./material-record";

function lazyMaterial(
  entry: Omit<UnopenedMaterial, "load" | "loaded" | "release" | "preview">,
  open: (signal: AbortSignal) => Promise<LibraryMaterial>,
): UnopenedMaterial {
  let task:
    | { controller: AbortController; result: Promise<LibraryMaterial>; material?: LibraryMaterial }
    | undefined;
  return {
    ...entry,
    // 只读预览由弹窗自己管理，不占用阅读页的加载结果。
    preview: open,
    load() {
      if (!task) {
        const controller = new AbortController();
        const result = open(controller.signal);
        task = { controller, result };
        void result.then(
          (material) => {
            if (task?.result === result) {
              task.material = material;
            }
          },
          () => {
            if (task?.result === result) {
              task = undefined;
            }
          },
        );
      }
      return task.result;
    },
    loaded: () => task?.material,
    release() {
      task?.controller.abort();
      task = undefined;
    },
  };
}

export function unopenedMaterial(
  record: StoredMaterial,
  read: LibrarySource["readAsset"],
  readBook: (fileName: string) => Promise<Textbook>,
): UnopenedMaterial {
  const { id, materialName, book, quiz, progress } = record;
  const info = readCatalogInfo(record.info, quiz !== null);
  validateProgress(progress, info);
  async function open(signal: AbortSignal) {
    const material = await restoreMaterial(record, read, readBook, signal);
    // 标题、作者、章节名和题型文案仅供列表展示，打开后以原件为准。
    const actual = catalogInfo(material);
    if (
      actual.format !== info.format ||
      actual.sectionCount !== info.sectionCount ||
      actual.questionCount !== info.questionCount ||
      actual.independentCount !== info.independentCount ||
      actual.currentQuestion !== info.currentQuestion
    ) {
      throw new Error("教材或题库与资料清单不符，请检查本地副本。");
    }
    return material;
  }
  return lazyMaterial(
    {
      id,
      materialName,
      bookFileName: book.fileName,
      book: null,
      loadBook: () => readBook(book.fileName),
      quiz: quiz
        ? {
            fileName: quiz.fileName,
            load: async () => decodeQuiz({ name: quiz.fileName, bytes: await read(quiz.digest) }),
          }
        : null,
      info,
      ...progress,
    },
    open,
  );
}

// 浏览器预览没有磁盘资料库，只保留重新解析需要的教材原件和题库原文。
export function browserEntry(material: LibraryMaterial): LibraryItem {
  const { book, quiz, ...progress } = material;
  const original = book.originalFile;
  const source = quiz?.source;
  if (!original || (quiz && !source)) {
    return material;
  }
  const loadBook = (signal?: AbortSignal) =>
    parseBookFile(new File([original], progress.bookFileName, { type: original.type }), signal);
  const savedQuiz = quiz && source ? { fileName: quiz.fileName, load: async () => source } : null;
  return lazyMaterial(
    { ...progress, info: catalogInfo(material), book: null, loadBook, quiz: savedQuiz },
    async (signal) => {
      const parsed = await loadBook(signal);
      const questions =
        savedQuiz && source
          ? await readQuiz(
              { name: savedQuiz.fileName, source },
              parsed,
              signal,
              quizModeForRestore(progress),
            )
          : null;
      return { ...progress, book: parsed, quiz: questions };
    },
  );
}

export function originalMaterial(item: LibraryItem | undefined) {
  return item?.book === null ? item.loaded() : item;
}

// 解析成功只补齐内存中的内容，和已确认的记录对应，不属于编辑。
export function sameMaterial(previous: LibraryItem | undefined, next: LibraryItem) {
  return previous === next || originalMaterial(previous) === next;
}
