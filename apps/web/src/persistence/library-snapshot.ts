import { createBookParser } from "@pageloop/reader";
import {
  type Asset,
  contentDigest,
  encodeAsset,
  type Library,
  type LibrarySource,
  type SaveRequest,
  type StoredMaterial,
} from "@pageloop/storage";
import type { LibraryMaterial, StudyData } from "../state/material";
import { type BackupRead, encodeMaterial, restoreMaterial } from "./material-record";

export type Snapshot = { library: Library; state: StudyData };

// 启动时收集完整的教材，备份预检只逐本试读。两条路径都不能并发启动多个 PDF 解析器。
export async function readMaterials(
  records: readonly StoredMaterial[],
  readAsset: (digest: string, remainingUses: number) => ReturnType<LibrarySource["readAsset"]>,
  visit: (material: LibraryMaterial) => void,
  options?: BackupRead,
) {
  const remaining = new Map<string, number>();
  for (const { book, quiz } of records) {
    for (const file of [book, quiz]) {
      if (file) {
        remaining.set(file.digest, (remaining.get(file.digest) ?? 0) + 1);
      }
    }
  }
  function read(digest: string) {
    const count = (remaining.get(digest) ?? 1) - 1;
    remaining.set(digest, count);
    return readAsset(digest, count);
  }
  const context = options ?? { purpose: "startup" as const, parseBook: createBookParser() };
  let loading = Promise.resolve();
  for (const record of records) {
    loading = loading.then(async () => {
      visit(await restoreMaterial(record, read, context));
    });
  }
  await loading;
}

export async function readSnapshot(storage: LibrarySource): Promise<Snapshot> {
  const library = await storage.load();
  // 复用的原件只读一次，最后一次使用时释放缓存。
  const files = new Map<string, ReturnType<LibrarySource["readAsset"]>>();
  function read(digest: string, count: number) {
    const bytes = files.get(digest) ?? storage.readAsset(digest);
    if (count) {
      files.set(digest, bytes);
    } else {
      files.delete(digest);
    }
    return bytes;
  }
  const materials: LibraryMaterial[] = [];
  await readMaterials(library.materials, read, (material) => materials.push(material));
  return {
    library,
    state: { materials, nextMaterialId: library.nextMaterialId, lastRemovedId: null },
  };
}

function collectAssets(records: StoredMaterial[]) {
  const known = new Set<string>();
  for (const record of records) {
    known.add(record.book.digest);
    if (record.quiz) {
      known.add(record.quiz.digest);
    }
  }
  const assets: Asset[] = [];
  const pending = new WeakMap<Blob, Promise<string>>();
  async function add(blob: Blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const digest = await contentDigest(bytes);
    if (!known.has(digest)) {
      known.add(digest);
      assets.push({ digest, base64: encodeAsset(bytes) });
    }
    return digest;
  }
  function asset(blob: Blob) {
    const operation = pending.get(blob) ?? add(blob);
    pending.set(blob, operation);
    return operation;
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
  const prior = new Map(previous.state.materials.map((material) => [material.id, material]));
  const records = new Map(saved.materials.map((record) => [record.id, record]));
  const order = state.materials.map((item) => item.id);
  const ids = new Set(order);
  if (
    ids.size !== order.length ||
    saved.materials.some(({ id }) => !ids.has(id) && !removals.has(id)) ||
    order.some((id) => removals.has(id))
  ) {
    throw new Error("资料清单缺项或编号异常，已停止保存，请核对本地资料库。");
  }
  // 在首次入库前就被移除的资料只消耗编号。编码期间的新移除留到下一笔处理。
  const removedIds = Array.from(removals).filter((id) => records.has(id));
  const { asset, assets } = collectAssets(saved.materials);
  const materials = await Promise.all(
    state.materials.map(async (material) => {
      const old = prior.get(material.id);
      const record = records.get(material.id);
      if (record && old === material) {
        return record;
      }
      return encodeMaterial(material, asset, old && record ? { material: old, record } : undefined);
    }),
  );

  const upserts = materials.filter((record) => !sameValue(record, records.get(record.id)));
  const reordered = saved.materials.some((entry, index) => entry.id !== order[index]);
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
    order,
    upserts,
    removedIds,
    assets,
  };
  return { request, state, materials };
}
