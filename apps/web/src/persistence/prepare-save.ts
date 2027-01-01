import type { SaveRequest } from "@pageloop/storage";
import type { StudyData } from "../state/material";
import { collectAssets } from "./collect-assets";
import { originalMaterial, sameMaterial } from "./lazy-material";
import type { Snapshot } from "./library-snapshot";
import { encodeMaterial } from "./material-record";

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
