import { BackupFailure, fields, uuid } from "./backup";
import type { Library, StoredFile } from "./library";

export type Invoke = (command: string, args?: Record<string, unknown>) => Promise<unknown>;

export const sendDesktop: Invoke = async (command, args) => {
  const api = "__TAURI__" in window ? window.__TAURI__ : null;
  if (!isRecord(api) || !isRecord(api.core) || typeof api.core.invoke !== "function") {
    throw new Error("无法连接桌面存储，请重试或重新启动应用。");
  }
  return api.core.invoke(command, args);
};

export function isMaintenanceWindow() {
  return "__PAGELOOP_MAINTENANCE__" in window && window.__PAGELOOP_MAINTENANCE__ === true;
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
      progress: record.progress,
    };
  });
  return { version: 1, generation, revision, nextMaterialId, materials };
}

// 普通窗口重开资料库时也需要核对和签收切换回执。
export type RecoveryReceipt = {
  operationId: string;
  generation: string;
  kind: "restore" | "rollback";
};

export function recoveryReceipt(
  value: unknown,
  failure: "UNCERTAIN" | "RECOVERY_REQUIRED" = "UNCERTAIN",
): RecoveryReceipt {
  const { operationId, generation, kind, ...extra } = fields(value, failure);
  if (
    Object.keys(extra).length ||
    !uuid(operationId) ||
    !uuid(generation) ||
    (kind !== "restore" && kind !== "rollback")
  ) {
    throw new BackupFailure(failure);
  }
  return { operationId, generation, kind };
}
