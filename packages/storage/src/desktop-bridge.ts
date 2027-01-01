import type { Library, StoredFile } from "./library";

export type Invoke = (command: string, args?: Record<string, unknown>) => Promise<unknown>;

export const sendDesktop: Invoke = async (command, args) => {
  const api = "__TAURI__" in window ? window.__TAURI__ : null;
  if (!isRecord(api) || !isRecord(api.core) || typeof api.core.invoke !== "function") {
    throw new Error("无法连接桌面存储，请重试或重新启动应用。");
  }
  return api.core.invoke(command, args);
};

function uuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function counter(value: unknown, min: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min;
}

function storedFile(value: unknown): StoredFile {
  if (
    !isRecord(value) ||
    typeof value.fileName !== "string" ||
    !value.fileName ||
    typeof value.digest !== "string" ||
    !/^[a-f0-9]{64}$/.test(value.digest)
  ) {
    throw new Error("资料文件信息损坏，请检查本地数据目录。");
  }
  return { fileName: value.fileName, digest: value.digest };
}

export function decodeLibrary(value: unknown): Library {
  if (
    !isRecord(value) ||
    value.version !== 1 ||
    !uuid(value.generation) ||
    !counter(value.revision, 0) ||
    !counter(value.nextMaterialId, 1) ||
    !Array.isArray(value.materials)
  ) {
    throw new Error("无法识别资料库格式，请检查数据版本。");
  }
  const { generation, revision, nextMaterialId } = value;
  const ids = new Set<number>();
  const materials = value.materials.map((record: unknown) => {
    if (
      !isRecord(record) ||
      !counter(record.id, 1) ||
      record.id >= nextMaterialId ||
      ids.has(record.id) ||
      typeof record.materialName !== "string" ||
      !record.materialName.trim()
    ) {
      throw new Error("资料编号或名称无效，请检查本地资料库。");
    }
    ids.add(record.id);
    return {
      id: record.id,
      materialName: record.materialName,
      book: storedFile(record.book),
      quiz: record.quiz === null ? null : storedFile(record.quiz),
      info: record.info,
      progress: record.progress,
    };
  });
  return { version: 1, generation, revision, nextMaterialId, materials };
}
