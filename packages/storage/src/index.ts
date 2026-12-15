import {
  type BackupExport,
  BackupFailure,
  createBackupCommands,
  type RestorePreflight,
  uuid,
} from "./backup";
import {
  createRecoveryCommands,
  type RecoveryCommands,
  type RecoveryReceipt,
  recoveryReceipt,
} from "./recovery";

export {
  type BackupExport,
  BackupFailure,
  type BackupSummary,
  MAX_BACKUP_ASSET_BYTES,
  type RestorePreflight,
  type RestorePreview,
} from "./backup";
export type {
  RecoveryCommands,
  RecoveryPoint,
  RecoveryReceipt,
  RecoveryReview,
  RecoveryStatus,
  RecoveryTarget,
} from "./recovery";

export type StoredFile = { fileName: string; digest: string };
export type StoredMaterial = {
  id: number;
  materialName: string;
  book: StoredFile;
  quiz: StoredFile | null;
  progress: unknown;
};

export type Library = {
  version: 1;
  generation: string;
  revision: number;
  nextMaterialId: number;
  materials: StoredMaterial[];
};

export type Asset = { digest: string; base64: string };
export type SaveRequest = {
  version: 1;
  generation: string;
  requestId: string;
  expectedRevision: number;
  nextMaterialId: number;
  order: number[];
  upserts: StoredMaterial[];
  removedIds: number[];
  assets: Asset[];
};

export type LibraryStorage = {
  backup?: BackupExport;
  preflight?: RestorePreflight;
  enterMaintenance?: () => Promise<void>;
  load: () => Promise<Library>;
  readAsset: (digest: string) => Promise<Uint8Array<ArrayBuffer>>;
  save: (request: SaveRequest) => Promise<number>;
  ready: () => Promise<RecoveryReceipt | null>;
  acknowledgeRecovery: (receipt: RecoveryReceipt) => Promise<void>;
  reload: () => Promise<void>;
  close: () => Promise<void>;
};

type Invoke = (command: string, args?: Record<string, unknown>) => Promise<unknown>;

export class RevisionConflict extends Error {
  constructor() {
    super("其他窗口已修改资料库。已暂停写入，请先保留本窗口中未保存的内容，再重新打开应用。");
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function counter(value: unknown, min: number): value is number {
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

function decodeLibrary(value: unknown): Library {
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

export async function contentDigest(bytes: Uint8Array<ArrayBuffer>) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function encodeAsset(bytes: Uint8Array) {
  // 每段取 3 的整倍数，只有最后一段可能包含 Base64 的填充字符。
  const block = 3 * 8192;
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += block) {
    chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + block))));
  }
  return chunks.join("");
}

export function desktopStorage(send: Invoke): LibraryStorage {
  // 一次桌面会话只绑定一个库，后续加载和迟到的应答均不能为旧请求换代。
  let generation: string | undefined;
  let pendingReceipt: RecoveryReceipt | null = null;

  function activeGeneration() {
    if (!generation) {
      throw new Error("尚未读取资料库，请先重新打开应用。");
    }
    return generation;
  }

  // 桥没有回执时无法判定写入结果。停止等待，不取消或更改原请求，交给用户决定是否重放。
  async function invoke(command: string, args?: Record<string, unknown>) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("等待桌面存储响应超时，请稍后重试。")), 60_000);
    });
    try {
      const response = args === undefined ? send(command) : send(command, args);
      return await Promise.race([response, timeout]);
    } catch (cause) {
      if (cause === "CONFLICT") {
        throw new RevisionConflict();
      }
      throw cause;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    ...createBackupCommands(send, decodeLibrary),
    async load() {
      const library = decodeLibrary(await invoke("load_library"));
      if (generation !== undefined && generation !== library.generation) {
        throw new RevisionConflict();
      }
      generation = library.generation;
      return library;
    },
    async readAsset(digest) {
      const encoded = await invoke("read_asset", { digest, generation: activeGeneration() });
      if (typeof encoded !== "string") {
        throw new Error("未收到资料原件。");
      }
      const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
      if ((await contentDigest(bytes)) !== digest) {
        throw new Error("资料原件校验失败，请检查本地副本。");
      }
      return bytes;
    },
    async save(request) {
      const expected = activeGeneration();
      if (pendingReceipt) {
        throw new BackupFailure("RECOVERY_REQUIRED");
      }
      if (request.generation !== expected) {
        throw new RevisionConflict();
      }
      const receipt = await invoke("save_library", { request });
      if (
        !isRecord(receipt) ||
        !counter(receipt.revision, 1) ||
        receipt.revision !== request.expectedRevision + 1
      ) {
        throw new Error("未收到正确的保存版本，请重试。");
      }
      if (receipt.generation !== expected) {
        throw new RevisionConflict();
      }
      return receipt.revision;
    },
    async ready() {
      const expected = activeGeneration();
      const result = await invoke("storage_ready");
      if (result === null) {
        // 宿主可能已收到签收，但窗口没有收到响应。重读后仍只签收本次操作。
        return pendingReceipt;
      }
      const receipt = recoveryReceipt(result, "RECOVERY_REQUIRED");
      if (
        receipt.generation !== expected ||
        (pendingReceipt &&
          (pendingReceipt.operationId !== receipt.operationId ||
            pendingReceipt.kind !== receipt.kind))
      ) {
        throw new RevisionConflict();
      }
      pendingReceipt = receipt;
      return receipt;
    },
    async acknowledgeRecovery(receipt) {
      const {
        operationId,
        generation: confirmed,
        kind,
      } = recoveryReceipt(receipt, "RECOVERY_REQUIRED");
      if (
        confirmed !== activeGeneration() ||
        operationId !== pendingReceipt?.operationId ||
        kind !== pendingReceipt.kind
      ) {
        throw new RevisionConflict();
      }
      try {
        await invoke("acknowledge_recovery", { operationId, generation: confirmed });
        pendingReceipt = null;
      } catch {
        throw new Error("未能确认切换记录。请保留全部资料目录，重新读取后核对。");
      }
    },
    async enterMaintenance() {
      try {
        await invoke("enter_maintenance");
      } catch (cause) {
        if (cause === "BUSY") {
          throw new BackupFailure("BUSY");
        }
        throw new Error("无法启动维护进程，请检查应用权限后重新打开。");
      }
    },
    async reload() {
      await invoke("finish_reload");
    },
    async close() {
      await invoke("finish_close");
    },
  };
}

const sendDesktop: Invoke = async (command, args) => {
  const api = "__TAURI__" in window ? window.__TAURI__ : null;
  if (!isRecord(api) || !isRecord(api.core) || typeof api.core.invoke !== "function") {
    throw new Error("无法连接桌面存储，请重试或重新启动应用。");
  }
  return api.core.invoke(command, args);
};

function isMaintenanceWindow() {
  return "__PAGELOOP_MAINTENANCE__" in window && window.__PAGELOOP_MAINTENANCE__ === true;
}

export function getDesktopRecovery(): RecoveryCommands | null {
  return isMaintenanceWindow() ? createRecoveryCommands(sendDesktop, decodeLibrary) : null;
}

export function getDesktopStorage(): LibraryStorage | null {
  if (isMaintenanceWindow()) {
    return null;
  }
  if (
    !("__TAURI__" in window) &&
    !("__TAURI_INTERNALS__" in window) &&
    !("isTauri" in window && window.isTauri === true)
  ) {
    return null;
  }
  return desktopStorage(sendDesktop);
}
