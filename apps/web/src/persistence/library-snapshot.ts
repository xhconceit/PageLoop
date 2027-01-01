import { createBookParser, parseBookFile } from "@pageloop/reader";
import {
  type Asset,
  contentDigest,
  encodeAsset,
  type Library,
  type LibrarySource,
  type SaveRequest,
  type StoredMaterial,
} from "@pageloop/storage";
import { catalogInfo } from "../materials/material-label";
import { decodeQuiz, readQuiz } from "../materials/read-quiz";
import type { LibraryItem, LibraryMaterial, StudyData, UnopenedMaterial } from "../state/material";
import { quizModeForRestore, readCatalogInfo, validateProgress } from "./material-progress";
import { encodeMaterial, restoreMaterial } from "./material-record";

export type Snapshot = {
  library: Library;
  state: StudyData;
  // 仅记录当前资料库已核验或已计算的摘要，不持有文件本身。
  digests: WeakMap<Blob, string>;
};

function bookReader(
  read: LibrarySource["readAsset"],
  digest: string,
  digests: Snapshot["digests"],
) {
  const parse = createBookParser(() => read(digest));
  return async (fileName: string) => {
    const book = await parse(fileName);
    if (book.originalFile) {
      digests.set(book.originalFile, digest);
    }
    return book;
  };
}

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

function unopened(
  record: StoredMaterial,
  read: LibrarySource["readAsset"],
  readBook: ReturnType<typeof bookReader>,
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

export function storedEntry(
  snapshot: Snapshot,
  read: LibrarySource["readAsset"],
  item: LibraryMaterial,
  index: number,
) {
  const previous = snapshot.state.materials[index];
  const record = snapshot.library.materials[index];
  if (record?.id !== item.id || !previous || !sameMaterial(previous, item)) {
    return;
  }
  if (!previous.book) {
    previous.release();
    return previous;
  }
  return unopened(record, read, bookReader(read, record.book.digest, snapshot.digests));
}

export async function readSnapshot(storage: LibrarySource): Promise<Snapshot> {
  const library = await storage.load();
  const read = storage.readAsset.bind(storage);
  const digests = new WeakMap<Blob, string>();
  // 只在组装清单时按摘要分组。条目只持有自己的解析器，不引用这张表。
  const readers = new Map<string, ReturnType<typeof bookReader>>();
  const materials = library.materials.map((record) => {
    const { digest } = record.book;
    const readBook = readers.get(digest) ?? bookReader(read, digest, digests);
    readers.set(digest, readBook);
    return unopened(record, read, readBook);
  });
  return {
    library,
    digests,
    state: { materials, nextMaterialId: library.nextMaterialId, lastRemovedId: null },
  };
}

function originalMaterial(item: LibraryItem | undefined) {
  return item?.book === null ? item.loaded() : item;
}

// 解析成功只补齐内存中的内容，和已确认的记录对应，不属于编辑。
export function sameMaterial(previous: LibraryItem | undefined, next: LibraryItem) {
  return previous === next || originalMaterial(previous) === next;
}

function collectAssets({ library, digests }: Snapshot) {
  const assets: Asset[] = [];
  const pending = new WeakMap<Blob, Promise<string>>();
  let known: Set<string> | undefined;

  async function add(blob: Blob) {
    // 旧引用可能已被移除。仅当当前快照仍登记该摘要时，才可省去上传。
    if (!known) {
      known = new Set();
      for (const { book, quiz } of library.materials) {
        known.add(book.digest);
        if (quiz) {
          known.add(quiz.digest);
        }
      }
    }
    const saved = digests.get(blob);
    if (saved && known.has(saved)) {
      return saved;
    }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const digest = saved ?? (await contentDigest(bytes));
    digests.set(blob, digest);
    if (!known.has(digest)) {
      known.add(digest);
      assets.push({ digest, base64: encodeAsset(bytes) });
    }
    return digest;
  }

  function asset(blob: Blob) {
    const digest = pending.get(blob) ?? add(blob);
    pending.set(blob, digest);
    return digest;
  }
  return { asset, assets };
}

// 数据库中的 JSON 字段顺序可能改变，按对象内容判断是否真的需要写入。
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }
  if (
    !a ||
    !b ||
    typeof a !== "object" ||
    typeof b !== "object" ||
    Array.isArray(a) !== Array.isArray(b)
  ) {
    return false;
  }
  return (
    Object.keys(a).length === Object.keys(b).length &&
    Object.entries(a).every(
      ([key, value]) => Object.hasOwn(b, key) && sameValue(value, Reflect.get(b, key)),
    )
  );
}

export async function prepareSave(
  previous: Snapshot,
  state: StudyData,
  removals: ReadonlySet<number>,
) {
  const saved = previous.library;
  const reordered =
    saved.materials.length !== state.materials.length ||
    saved.materials.some(({ id }, index) => id !== state.materials[index]?.id);
  const order = reordered ? state.materials.map(({ id }) => id) : undefined;
  if (order) {
    const ids = new Set(order);
    if (
      ids.size !== order.length ||
      saved.materials.some(({ id }) => !ids.has(id) && !removals.has(id))
    ) {
      throw new Error("资料清单缺项或编号异常，已停止保存，请核对本地资料库。");
    }
  }
  if (removals.size && state.materials.some(({ id }) => removals.has(id))) {
    throw new Error("资料清单仍包含已移除的教材，已停止保存，请核对本地资料库。");
  }
  // 顺序未变时，资料与已确认的记录按下标一一对应。只有重排后才需要按 ID 查找。
  const indices = reordered ? new Map(saved.materials.map(({ id }, index) => [id, index])) : null;
  function previousIndex(id: number, index: number) {
    return indices ? (indices.get(id) ?? -1) : index;
  }
  // 在首次入库前就被移除的资料只消耗编号。编码期间的新移除留到下一笔处理。
  const removedIds = Array.from(removals).filter((id) => indices?.has(id));
  const { asset, assets } = collectAssets(previous);
  const materials = await Promise.all(
    state.materials.map((material, index) => {
      const prior = previousIndex(material.id, index);
      const old = previous.state.materials[prior];
      const record = saved.materials[prior];
      if (record && sameMaterial(old, material)) {
        return record;
      }
      if (!material.book) {
        throw new Error("未打开的资料与原清单不符，已停止保存。");
      }
      const original = originalMaterial(old);
      return encodeMaterial(
        material,
        asset,
        original && record ? { material: original, record } : undefined,
      );
    }),
  );

  const upserts = materials.filter(
    (record, index) => !sameValue(record, saved.materials[previousIndex(record.id, index)]),
  );
  const nextMaterialId = state.nextMaterialId;
  if (!upserts.length && !reordered && nextMaterialId === saved.nextMaterialId) {
    return null;
  }

  const request: SaveRequest = {
    version: 1,
    generation: saved.generation,
    requestId: `${saved.revision}:${crypto.randomUUID()}`,
    expectedRevision: saved.revision,
    nextMaterialId,
    ...(order && { order }),
    upserts,
    removedIds,
    assets,
  };
  return { request, state, materials };
}
