import { createBookParser } from "@pageloop/reader";
import type { Library, LibrarySource } from "@pageloop/storage";
import type { LibraryMaterial, StudyData } from "../state/material";
import { sameMaterial, unopenedMaterial } from "./lazy-material";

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
  return unopenedMaterial(record, read, bookReader(read, record.book.digest, snapshot.digests));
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
    return unopenedMaterial(record, read, readBook);
  });
  return {
    library,
    digests,
    state: { materials, nextMaterialId: library.nextMaterialId, lastRemovedId: null },
  };
}
