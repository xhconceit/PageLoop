import {
  BackupFailure,
  type Candidate,
  candidate,
  count,
  createBackupTransport,
  fields,
  isDigest,
  uuid,
} from "./backup";
import type { Library, LibraryStorage } from "./index";

export type RecoveryPoint = {
  generation: string;
  revision: number;
  nextMaterialId: number;
  materialCount: number;
};

export type RecoveryTarget =
  | ({ kind: "normal" } & RecoveryPoint)
  | {
      kind: "damaged" | "missing";
      generation: null;
      revision: null;
      nextMaterialId: null;
      materialCount: null;
    };

export type RecoveryReceipt = {
  operationId: string;
  generation: string;
  kind: "restore" | "rollback";
};

export type RecoveryStatus = {
  active: RecoveryTarget;
  previous: RecoveryPoint[];
  interrupted: boolean;
  receipt: RecoveryReceipt | null;
  availableBytes: number;
};

export type RecoveryReview = Candidate & {
  target: RecoveryTarget;
  availableBytes: number;
  kind: RecoveryReceipt["kind"];
};

export type RecoveryCommands = {
  status(): Promise<RecoveryStatus>;
  choose(): Promise<string | null>;
  rollback(generation: string): Promise<string>;
  prepare(operationId: string): Promise<RecoveryReview>;
  source(operationId: string): Pick<LibraryStorage, "load" | "readAsset">;
  finish(operationId: string, sha256: string): Promise<RecoveryReview>;
  cancel(operationId: string): Promise<void>;
  commit(
    operationId: string,
    review: RecoveryReview,
    confirmEmpty: boolean,
  ): Promise<RecoveryReceipt>;
  result(operationId: string): Promise<RecoveryReceipt | null>;
  leave(): Promise<void>;
};

function point(value: unknown): RecoveryPoint {
  const { generation, revision, nextMaterialId, materialCount, ...extra } = fields(
    value,
    "INVALID",
  );
  if (
    Object.keys(extra).length ||
    !uuid(generation) ||
    !count(revision) ||
    !count(materialCount) ||
    !count(nextMaterialId) ||
    nextMaterialId <= materialCount
  ) {
    throw new BackupFailure("INVALID");
  }
  return { generation, revision, nextMaterialId, materialCount };
}

function target(value: unknown): RecoveryTarget {
  const { kind, ...data } = fields(value, "INVALID");
  if (kind === "normal") {
    return { kind, ...point(data) };
  }
  const { generation, revision, nextMaterialId, materialCount, ...extra } = data;
  if (
    Object.keys(extra).length ||
    (kind !== "missing" && kind !== "damaged") ||
    generation !== null ||
    revision !== null ||
    nextMaterialId !== null ||
    materialCount !== null
  ) {
    throw new BackupFailure("INVALID");
  }
  return { kind, generation, revision, nextMaterialId, materialCount };
}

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

function status(value: unknown): RecoveryStatus {
  const { active, previous, interrupted, receipt, availableBytes, ...extra } = fields(
    value,
    "INVALID",
  );
  if (
    Object.keys(extra).length ||
    !Array.isArray(previous) ||
    typeof interrupted !== "boolean" ||
    !count(availableBytes)
  ) {
    throw new BackupFailure("INVALID");
  }
  const current = target(active);
  const switched = receipt === null ? null : recoveryReceipt(receipt);
  const retained = previous.map(point);
  const ids = new Set(retained.map((old) => old.generation.toLowerCase()));
  if (
    ids.size !== retained.length ||
    (current.kind === "normal" && ids.has(current.generation.toLowerCase())) ||
    (switched && current.kind === "normal" && switched.generation !== current.generation)
  ) {
    throw new BackupFailure("RECOVERY_REQUIRED");
  }
  return { active: current, previous: retained, interrupted, receipt: switched, availableBytes };
}

function review(value: unknown): RecoveryReview {
  const { target: state, availableBytes, kind, ...data } = fields(value, "INVALID");
  const current = target(state);
  if (!count(availableBytes) || (kind !== "restore" && kind !== "rollback")) {
    throw new BackupFailure("INVALID");
  }
  return {
    ...candidate(data, current.generation, current.nextMaterialId),
    target: current,
    availableBytes,
    kind,
  };
}

function identifier(value: unknown) {
  if (!uuid(value)) {
    throw new BackupFailure("INVALID");
  }
  return value;
}

// 维护窗口只取得独立候选的只读适配器。切换后必须在新进程中建立正式读写会话。
export function createRecoveryCommands(
  send: (command: string, args?: Record<string, unknown>) => Promise<unknown>,
  decodeLibrary: (value: unknown) => Library,
): RecoveryCommands {
  const { invoke, source } = createBackupTransport(send, decodeLibrary);
  return {
    async status() {
      return status(await invoke("maintenance_status"));
    },
    async choose() {
      const id = await invoke("choose_recovery");
      return id === null ? null : identifier(id);
    },
    async rollback(generation) {
      return identifier(await invoke("choose_rollback", { generation: identifier(generation) }));
    },
    async prepare(operationId) {
      return review(await invoke("prepare_recovery", { operationId }));
    },
    source: (operationId) => source("recovery", operationId),
    async finish(operationId, sha256) {
      if (!isDigest(sha256)) {
        throw new BackupFailure("INVALID");
      }
      return review(await invoke("finish_recovery", { operationId, sha256 }));
    },
    async cancel(operationId) {
      await invoke("cancel_recovery", { operationId });
    },
    async commit(operationId, preview, confirmEmpty) {
      const { generation, sha256, materialCount, kind } = review(preview);
      if (confirmEmpty !== (materialCount === 0)) {
        throw new BackupFailure("INVALID");
      }
      const result = recoveryReceipt(
        await invoke("commit_recovery", { operationId, generation, sha256, confirmEmpty }),
      );
      if (
        result.operationId !== operationId ||
        result.generation !== generation ||
        result.kind !== kind
      ) {
        throw new BackupFailure("UNCERTAIN");
      }
      return result;
    },
    async result(operationId) {
      const result = await invoke("recovery_result", { operationId });
      if (result === null) {
        return null;
      }
      const receipt = recoveryReceipt(result);
      if (receipt.operationId !== operationId) {
        throw new BackupFailure("UNCERTAIN");
      }
      return receipt;
    },
    async leave() {
      await invoke("leave_maintenance");
    },
  };
}
