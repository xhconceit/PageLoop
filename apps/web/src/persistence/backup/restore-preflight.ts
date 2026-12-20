import {
  BackupFailure,
  type Library,
  type RestorePreflight,
  type RestorePreview,
} from "@pageloop/storage";
import { matchesPreview, validateTrial } from "./backup-trial";

export type PreflightState =
  | {
      phase: "idle" | "prompt" | "choosing" | "preparing" | "validating" | "sealing" | "cancelling";
    }
  | { phase: "failed"; message: string }
  | { phase: "release-error"; operationId: string }
  | { phase: "complete"; operationId: string; preview: RestorePreview };

type Session = {
  current: () => PreflightState;
  report: (state: PreflightState) => void;
  target: () => Pick<Library, "generation" | "revision" | "nextMaterialId"> | undefined;
};

function checkTarget(session: Session, preview: RestorePreview) {
  const target = session.target();
  if (
    !target ||
    target.generation !== preview.targetGeneration ||
    target.revision !== preview.targetRevision ||
    target.nextMaterialId !== preview.targetNextMaterialId
  ) {
    throw new BackupFailure("CONFLICT");
  }
}

function failure(cause: unknown) {
  if (cause instanceof BackupFailure) {
    switch (cause.code) {
      case "CONFLICT":
        return "备份文件或当前资料库已变化。请核对版本后重新预检。";
      case "PERMISSION":
        return "无法读取备份或创建暂存副本。请检查文件与目录权限后重试。";
      case "NO_SPACE":
      case "BUSY":
      case "UNSUPPORTED":
      case "LIMIT":
      case "IO":
        return cause.message;
      case "EXISTS":
      case "INVALID":
      case "PENDING":
      case "UNCERTAIN":
        break;
    }
  }
  return "无法校验全部资料、原件和学习记录。请检查备份是否完整，或选择其他备份。";
}

// 预检只读本窗口的提交点，不要求保存队列执行任何操作。结果关闭前保留同一份封存候选。
export function createRestorePreflight(bridge: RestorePreflight, session: Session) {
  let disposed = false;
  let controller: AbortController | undefined;

  function report(state: PreflightState) {
    if (!disposed) {
      session.report(state);
    }
  }

  function open() {
    if (!disposed && session.current().phase === "idle" && session.target()) {
      report({ phase: "prompt" });
    }
  }

  async function release(operationId: string, next: PreflightState) {
    report({ phase: "cancelling" });
    try {
      await bridge.cancel(operationId);
      report(next);
    } catch {
      // 释放未确认时，不能开启下一个任务或把旧回执归给新的操作。
      report({ phase: "release-error", operationId });
    }
  }

  async function inspect(operationId: string, signal: AbortSignal) {
    signal.throwIfAborted();
    report({ phase: "preparing" });
    const preview = await bridge.prepare(operationId);
    signal.throwIfAborted();
    checkTarget(session, preview);
    report({ phase: "validating" });
    await validateTrial(bridge.source(operationId), preview, signal);
    signal.throwIfAborted();
    checkTarget(session, preview);
    report({ phase: "sealing" });
    const sealed = await bridge.finish(operationId, preview.sha256);
    signal.throwIfAborted();
    checkTarget(session, sealed);
    if (!matchesPreview(preview, sealed)) {
      throw new BackupFailure("INVALID");
    }
    report({ phase: "complete", operationId, preview: sealed });
  }

  async function fail(operationId: string | null, signal: AbortSignal, cause: unknown) {
    const next: PreflightState = signal.aborted
      ? { phase: "idle" }
      : { phase: "failed", message: failure(cause) };
    if (operationId) {
      await release(operationId, next);
    } else {
      report(next);
    }
  }

  async function run() {
    if (disposed || session.current().phase !== "prompt") {
      return;
    }
    if (!session.target()) {
      report({ phase: "failed", message: failure(new BackupFailure("CONFLICT")) });
      return;
    }
    controller = new AbortController();
    const { signal } = controller;
    let operationId: string | null = null;
    report({ phase: "choosing" });
    try {
      operationId = await bridge.choose();
      if (!operationId) {
        report({ phase: "idle" });
        return;
      }
      await inspect(operationId, signal);
    } catch (cause) {
      await fail(operationId, signal, cause);
    } finally {
      if (controller?.signal === signal) {
        controller = undefined;
      }
    }
  }

  async function cancel() {
    const state = session.current();
    switch (state.phase) {
      case "idle":
      case "cancelling":
        return;
      case "prompt":
      case "failed":
        report({ phase: "idle" });
        return;
      case "complete":
      case "release-error":
        await release(state.operationId, { phase: "idle" });
        return;
      case "choosing":
      case "preparing":
      case "validating":
      case "sealing":
        report({ phase: "cancelling" });
        controller?.abort();
    }
  }

  function dispose() {
    disposed = true;
    void cancel();
  }

  return { open, run, cancel, dispose };
}
