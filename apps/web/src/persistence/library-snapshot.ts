import { createBookParser } from "@pageloop/reader";
import {
  type Asset,
  contentDigest,
  encodeAsset,
  type Library,
  type LibrarySource,
  type SaveRequest,
} from "@pageloop/storage";
import type { LibraryMaterial, StudyData } from "../state/material";
import { encodeMaterial, restoreMaterial } from "./material-record";

export type Snapshot = { library: Library; state: StudyData };

export async function readSnapshot(storage: LibrarySource): Promise<Snapshot> {
  const library = await storage.load();
  // 同一次启动只读一次共享原件，最后一次使用后释放缓存。
  const remaining = new Map<string, number>();
  for (const { book, quiz } of library.materials) {
    for (const file of [book, quiz]) {
      if (file) {
        remaining.set(file.digest, (remaining.get(file.digest) ?? 0) + 1);
      }
    }
  }
  const files = new Map<string, ReturnType<LibrarySource["readAsset"]>>();
  function read(digest: string) {
    const count = (remaining.get(digest) ?? 1) - 1;
    remaining.set(digest, count);
    const bytes = files.get(digest) ?? storage.readAsset(digest);
    if (count) {
      files.set(digest, bytes);
    } else {
      files.delete(digest);
    }
    return bytes;
  }
  const materials: LibraryMaterial[] = [];
  const parseBook = createBookParser();
  // 逐本处理，避免同时启动多个 PDF 解析器。
  let loading = Promise.resolve();
  for (const record of library.materials) {
    loading = loading.then(async () => {
      materials.push(await restoreMaterial(record, read, parseBook));
    });
  }
  await loading;
  return {
    library,
    state: { materials, nextMaterialId: library.nextMaterialId, lastRemovedId: null },
  };
}

function collectAssets(previous: Snapshot) {
  const known = new Set<string>();
  const assets: Asset[] = [];
  let digests: WeakMap<Blob, string | Promise<string>> | undefined;
  async function add(blob: Blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const digest = await contentDigest(bytes);
    if (!known.has(digest)) {
      known.add(digest);
      assets.push({ digest, base64: encodeAsset(bytes) });
    }
    return digest;
  }
  async function asset(blob: Blob) {
    // 仅在处理原件时索引已确认的快照。新资料可以沿用同一不可变 Blob 的摘要。
    if (!digests) {
      digests = new WeakMap();
      for (const [index, record] of previous.library.materials.entries()) {
        known.add(record.book.digest);
        if (record.quiz) {
          known.add(record.quiz.digest);
        }
        const saved = previous.state.materials[index];
        if (saved?.id === record.id && saved.book.originalFile) {
          digests.set(saved.book.originalFile, record.book.digest);
        }
      }
    }
    const digest = digests.get(blob) ?? add(blob);
    digests.set(blob, digest);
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
      if (record && old === material) {
        return record;
      }
      return encodeMaterial(material, asset, old && record ? { material: old, record } : undefined);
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
