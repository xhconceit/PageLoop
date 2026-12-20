import type { Library, LibrarySource } from "./library";

export const MAX_BACKUP_ASSET_BYTES = 128 * 1024 ** 2;

type SnapshotInfo = {
  backupId: string;
  createdAt: string;
  sourceGeneration: string;
  sourceRevision: number;
  materialCount: number;
  objectCount: number;
  totalBytes: number;
  sha256: string;
};

export type BackupSummary = SnapshotInfo & { fileName: string };

export type Candidate = SnapshotInfo & {
  sourceNextMaterialId: number;
  generation: string;
  revision: 0;
  nextMaterialId: number;
};

export type RestorePreview = Candidate & {
  targetGeneration: string;
  targetRevision: number;
  targetNextMaterialId: number;
};

export type BackupExport = {
  choose(): Promise<string | BackupSummary | null>;
  prepare(operationId: string, generation: string, revision: number): Promise<BackupSummary>;
  source(operationId: string): LibrarySource;
  publish(operationId: string): Promise<BackupSummary>;
  acknowledge(summary: BackupSummary): Promise<void>;
  cancel(operationId: string): Promise<void>;
};

export type RestorePreflight = {
  choose(): Promise<string | null>;
  prepare(operationId: string): Promise<RestorePreview>;
  source(operationId: string): LibrarySource;
  finish(operationId: string, sha256: string): Promise<RestorePreview>;
  cancel(operationId: string): Promise<void>;
};

const messages = {
  BUSY: "正在处理其他资料库任务，请稍后重试。",
  CONFLICT: "资料库或保存版本已变化，请保留未保存的内容，重新打开应用后再备份。",
  EXISTS: "目标已有同名文件，请选择其他位置。已有文件已保留。",
  NO_SPACE: "备份或临时目录可用空间不足，请释放空间后重试。",
  PERMISSION: "无法使用此目录，请选择资料库以外可写的文件夹。",
  INVALID: "资料、原件或备份校验失败，请核对资料库后重试。",
  UNSUPPORTED: "备份版本不兼容，请使用支持该版本的 PageLoop 打开。",
  LIMIT: "备份超过首版支持的大小、数量或处理时间限制，请核对资料后重试。",
  IO: "备份读写失败，请检查磁盘空间和权限。当前学习记录仍保留。",
  PENDING: "还未收到发布结果，请核对本次操作，避免重复导出。",
  UNCERTAIN: "无法确认上次备份是否完整。请保留现场，核对目标文件夹中的文件。",
  RECOVERY_REQUIRED: "无法核实资料库切换记录。请保留所有资料目录，进入恢复维护检查。",
  LOCATION_CONFLICT:
    "无法确认新旧资料库的位置。请退出所有版本，保留新旧目录，核对资料库绑定后重试。",
  UPGRADE_REQUIRED:
    "旧版资料库尚未登记。请先退出旧版，正常启动新版 PageLoop 完成升级，再进入恢复维护。",
};

export class BackupFailure extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
  }
}

function isCode(value: unknown): value is keyof typeof messages {
  return typeof value === "string" && Object.hasOwn(messages, value);
}

export function uuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}

export function count(value: unknown, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= max;
}

export function isDigest(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

// 以 4 个字符的整倍数分段，避免将整本书展开成字符数组再复制进字节数组。
function decodeAsset(encoded: unknown) {
  if (typeof encoded !== "string" || !encoded.length || encoded.length % 4 !== 0) {
    throw new BackupFailure("INVALID");
  }
  const padding = Number(encoded.endsWith("=")) + Number(encoded.endsWith("=="));
  const length = (encoded.length / 4) * 3 - padding;
  if (length > MAX_BACKUP_ASSET_BYTES) {
    throw new BackupFailure("LIMIT");
  }
  const bytes = new Uint8Array(length);
  const block = 4 * 8192;
  let offset = 0;
  for (let start = 0; start < encoded.length; start += block) {
    let chunk: string;
    try {
      chunk = atob(encoded.slice(start, start + block));
    } catch {
      throw new BackupFailure("INVALID");
    }
    for (let index = 0; index < chunk.length; index++) {
      bytes[offset++] = chunk.charCodeAt(index);
    }
  }
  if (offset !== length) {
    throw new BackupFailure("INVALID");
  }
  return bytes;
}

type Failure = "PENDING" | "INVALID" | "UNCERTAIN" | "RECOVERY_REQUIRED";

export function fields(value: unknown, failure: Failure): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new BackupFailure(failure);
  }
  return { ...value };
}

function snapshot(value: Record<string, unknown>, failure: Failure): SnapshotInfo {
  const {
    backupId,
    createdAt,
    sourceGeneration,
    sourceRevision,
    materialCount,
    objectCount,
    totalBytes,
    sha256,
  } = value;
  if (
    !uuid(backupId) ||
    !uuid(sourceGeneration) ||
    sourceGeneration.toLowerCase() === backupId.toLowerCase() ||
    typeof createdAt !== "string" ||
    !/(Z|\+00:00)$/.test(createdAt) ||
    !Number.isFinite(Date.parse(createdAt)) ||
    !count(sourceRevision) ||
    !count(materialCount, 2048) ||
    !count(objectCount, 4096) ||
    !count(totalBytes, 1024 ** 3) ||
    !totalBytes ||
    !isDigest(sha256)
  ) {
    throw new BackupFailure(failure);
  }
  return {
    backupId,
    createdAt,
    sourceGeneration,
    sourceRevision,
    materialCount,
    objectCount,
    totalBytes,
    sha256,
  };
}

function receipt(value: unknown, failure: Failure): BackupSummary {
  const { fileName, ...data } = fields(value, failure);
  const info = snapshot(data, failure);
  if (fileName !== `PageLoop-${info.backupId}.zip`) {
    throw new BackupFailure(failure);
  }
  return { ...info, fileName };
}

export function candidate(
  value: unknown,
  targetGeneration: string | null,
  targetNextMaterialId: number | null,
): Candidate {
  const { generation, revision, nextMaterialId, sourceNextMaterialId, ...data } = fields(
    value,
    "INVALID",
  );
  const info = snapshot(data, "INVALID");
  if (
    Object.keys(data).length !== Object.keys(info).length ||
    !uuid(generation) ||
    [targetGeneration, info.sourceGeneration, info.backupId].some(
      (id) => id?.toLowerCase() === generation.toLowerCase(),
    ) ||
    revision !== 0 ||
    !count(sourceNextMaterialId) ||
    sourceNextMaterialId <= info.materialCount ||
    nextMaterialId !==
      Math.max(targetNextMaterialId ?? sourceNextMaterialId, sourceNextMaterialId) ||
    (info.objectCount === 0) !== (info.materialCount === 0) ||
    info.objectCount > info.materialCount * 2
  ) {
    throw new BackupFailure("INVALID");
  }
  return {
    ...info,
    generation,
    revision,
    nextMaterialId,
    sourceNextMaterialId,
  };
}

function preview(value: unknown): RestorePreview {
  const { targetGeneration, targetRevision, targetNextMaterialId, ...data } = fields(
    value,
    "INVALID",
  );
  if (
    !uuid(targetGeneration) ||
    !count(targetRevision) ||
    !count(targetNextMaterialId) ||
    targetNextMaterialId < 1
  ) {
    throw new BackupFailure("INVALID");
  }
  return {
    ...candidate(data, targetGeneration, targetNextMaterialId),
    targetGeneration,
    targetRevision,
    targetNextMaterialId,
  };
}

export function createBackupTransport(
  send: (command: string, args?: Record<string, unknown>) => Promise<unknown>,
  decodeLibrary: (value: unknown) => Library,
) {
  const selectors = new Set(["choose_restore", "choose_backup", "choose_recovery"]);
  const writes = new Set(["publish_backup", "commit_recovery"]);
  function dispatch(command: string, args?: Record<string, unknown>) {
    return args ? send(command, args) : send(command);
  }
  // 原生选择器由用户决定等待多久。发布一旦发出，丢失回执时只能核对原操作。
  async function invoke(command: string, args?: Record<string, unknown>) {
    if (args && "operationId" in args && !uuid(args.operationId)) {
      throw new BackupFailure("INVALID");
    }
    const publishing = writes.has(command);
    const failure = new BackupFailure(publishing ? "PENDING" : "IO");
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (selectors.has(command)) {
        return await send(command);
      }
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(failure), 120_000);
      });
      return await Promise.race([dispatch(command, args), timeout]);
    } catch (cause) {
      if (!isCode(cause) || (publishing && cause === "BUSY")) {
        throw failure;
      }
      throw new BackupFailure(cause);
    } finally {
      clearTimeout(timer);
    }
  }
  // 只读适配器不经过正式资料库的代号绑定，不暴露 ready 或 save。
  function source(purpose: "backup" | "restore" | "recovery", operationId: string): LibrarySource {
    return {
      async load() {
        return decodeLibrary(await invoke(`load_${purpose}`, { operationId }));
      },
      async readAsset(digest) {
        if (!isDigest(digest)) {
          throw new BackupFailure("INVALID");
        }
        return decodeAsset(await invoke(`read_${purpose}_asset`, { operationId, digest }));
      },
    };
  }
  return { invoke, source };
}

export function createBackupCommands(
  send: (command: string, args?: Record<string, unknown>) => Promise<unknown>,
  decodeLibrary: (value: unknown) => Library,
): { backup: BackupExport; preflight: RestorePreflight } {
  const { invoke, source } = createBackupTransport(send, decodeLibrary);
  const backup: BackupExport = {
    async choose() {
      const selected = await invoke("choose_backup");
      if (selected === null || uuid(selected)) {
        return selected;
      }
      return receipt(selected, "UNCERTAIN");
    },
    async prepare(operationId, generation, revision) {
      const summary = receipt(
        await invoke("prepare_backup", { operationId, generation, revision }),
        "INVALID",
      );
      if (summary.sourceGeneration !== generation || summary.sourceRevision !== revision) {
        throw new BackupFailure("CONFLICT");
      }
      return summary;
    },
    source: (operationId) => source("backup", operationId),
    async publish(operationId) {
      return receipt(await invoke("publish_backup", { operationId }), "PENDING");
    },
    async acknowledge({ backupId, sha256 }) {
      await invoke("acknowledge_backup", { backupId, sha256 });
    },
    async cancel(operationId) {
      await invoke("cancel_backup", { operationId });
    },
  };

  const preflight: RestorePreflight = {
    async choose() {
      const selected = await invoke("choose_restore");
      if (selected === null || uuid(selected)) {
        return selected;
      }
      throw new BackupFailure("INVALID");
    },
    async prepare(operationId) {
      return preview(await invoke("prepare_restore", { operationId }));
    },
    source: (operationId) => source("restore", operationId),
    async finish(operationId, sha256) {
      if (!isDigest(sha256)) {
        throw new BackupFailure("INVALID");
      }
      return preview(await invoke("finish_restore", { operationId, sha256 }));
    },
    async cancel(operationId) {
      await invoke("cancel_restore", { operationId });
    },
  };
  return { backup, preflight };
}
