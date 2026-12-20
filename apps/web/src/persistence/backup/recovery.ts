import {
  BackupFailure,
  type RecoveryCommands,
  type RecoveryPoint,
  type RecoveryReceipt,
  type RecoveryReview,
  type RecoveryStatus,
} from "@pageloop/storage";
import { create } from "zustand";
import { matchesPreview, validateTrial } from "./backup-trial";

type Candidate = { operationId: string; preview: RecoveryReview };
export type RecoveryTask =
  | { phase: "idle"; error?: string }
  | { phase: "choosing" | "preparing" | "validating" | "sealing" | "cancelling" | "leaving" }
  | { phase: "release-error"; operationId: string }
  | ({ phase: "review" } & Candidate)
  | { phase: "committing" }
  | ({ phase: "pending" | "querying"; message: string } & Candidate)
  | { phase: "committed"; receipt: RecoveryReceipt; error?: string };

type State =
  | { phase: "loading" }
  | { phase: "failed"; message: string }
  | { phase: "ready"; status: RecoveryStatus; task: RecoveryTask };

function failure(cause: unknown) {
  if (cause instanceof BackupFailure) {
    switch (cause.code) {
      case "BUSY":
        return "资料库正忙。请保存并退出其他 PageLoop 窗口后重试。";
      case "CONFLICT":
        return "来源、当前资料库或独立副本已变化。请重新检查并核对版本。";
      case "PERMISSION":
        return "无法读取来源或写入独立目录。请检查文件和目录权限后重试。";
      case "NO_SPACE":
        return "可用空间不足。请在其他位置释放空间，保留全部资料库目录。";
      case "IO":
        return "资料库读写中断。请检查磁盘、权限和可用空间后重试。";
      case "UNSUPPORTED":
      case "LIMIT":
      case "LOCATION_CONFLICT":
      case "UPGRADE_REQUIRED":
        return cause.message;
      case "RECOVERY_REQUIRED":
      case "UNCERTAIN":
        return "无法核实切换记录。请保留全部目录，核对资料库和操作记录，必要时寻求人工恢复。";
      case "PENDING":
        return "尚未收到切换回执，请核对本次操作。";
      case "INVALID":
      case "EXISTS":
        break;
    }
  }
  return "无法验证全部资料、原件和学习记录，请检查来源是否完整。";
}

function checkPreview(
  status: RecoveryStatus,
  previous: RecoveryPoint | undefined,
  preview: RecoveryReview,
) {
  if (!matchesPreview(status.active, preview.target)) {
    throw new BackupFailure("CONFLICT");
  }
  if (!previous) {
    if (preview.kind !== "restore") {
      throw new BackupFailure("INVALID");
    }
    return;
  }
  if (
    preview.kind !== "rollback" ||
    previous.generation !== preview.sourceGeneration ||
    previous.revision !== preview.sourceRevision ||
    previous.nextMaterialId !== preview.sourceNextMaterialId ||
    previous.materialCount !== preview.materialCount
  ) {
    throw new BackupFailure("CONFLICT");
  }
}

function checkSeal(preview: RecoveryReview, sealed: RecoveryReview) {
  // 两次核验间可用空间可以变化，确认时显示最新值。其余每个字段都必须匹配。
  const { target, ...expected } = preview;
  const { target: actual, ...result } = sealed;
  if (
    !matchesPreview(target, actual) ||
    !matchesPreview({ ...expected, availableBytes: result.availableBytes }, result)
  ) {
    throw new BackupFailure("CONFLICT");
  }
}

// 与维护窗口同寿命。普通资料库、学习状态和保存队列都不参与此流程。
export function createRecovery(bridge: RecoveryCommands) {
  const useRecoveryState = create<{ state: State }>(() => ({ state: { phase: "loading" } }));
  const current = () => useRecoveryState.getState().state;
  let disposed = false;
  let controller: AbortController | undefined;

  function report(state: State) {
    if (!disposed) {
      useRecoveryState.setState({ state });
    }
  }

  function task(next: RecoveryTask) {
    const state = current();
    if (state.phase === "ready") {
      report({ ...state, task: next });
    }
  }

  async function readStatus(error?: string) {
    try {
      const status = await bridge.status();
      report({
        phase: "ready",
        status,
        task: error ? { phase: "idle", error } : { phase: "idle" },
      });
    } catch (cause) {
      report({ phase: "failed", message: failure(cause) });
    }
  }

  function refresh() {
    const state = current();
    if (
      !disposed &&
      (state.phase === "failed" || (state.phase === "ready" && state.task.phase === "idle"))
    ) {
      report({ phase: "loading" });
      return readStatus();
    }
  }

  async function release(operationId: string, error?: string) {
    task({ phase: "cancelling" });
    try {
      await bridge.cancel(operationId);
      // 等待确认时其他实例可能已经保存新进度。重新检查后再开放入口并返回焦点。
      if (!disposed) {
        await readStatus(error);
      }
    } catch {
      task({ phase: "release-error", operationId });
    }
  }

  async function inspect(
    status: RecoveryStatus,
    previous: RecoveryPoint | undefined,
    operationId: string,
    signal: AbortSignal,
  ) {
    signal.throwIfAborted();
    task({ phase: "preparing" });
    const preview = await bridge.prepare(operationId);
    signal.throwIfAborted();
    checkPreview(status, previous, preview);
    task({ phase: "validating" });
    await validateTrial(bridge.source(operationId), preview, signal);
    signal.throwIfAborted();
    task({ phase: "sealing" });
    const sealed = await bridge.finish(operationId, preview.sha256);
    signal.throwIfAborted();
    checkSeal(preview, sealed);
    task({ phase: "review", operationId, preview: sealed });
  }

  async function failSelection(operationId: string | null, signal: AbortSignal, cause: unknown) {
    const error = signal.aborted ? undefined : failure(cause);
    if (operationId) {
      await release(operationId, error);
    } else {
      task(error ? { phase: "idle", error } : { phase: "idle" });
    }
  }

  async function run(status: RecoveryStatus, previous: RecoveryPoint | undefined) {
    controller = new AbortController();
    const { signal } = controller;
    let operationId: string | null = null;
    task({ phase: "choosing" });
    try {
      operationId = previous ? await bridge.rollback(previous.generation) : await bridge.choose();
      if (!operationId) {
        task({ phase: "idle" });
        return;
      }
      await inspect(status, previous, operationId, signal);
    } catch (cause) {
      await failSelection(operationId, signal, cause);
    } finally {
      if (controller?.signal === signal) {
        controller = undefined;
      }
    }
  }

  async function choose(generation?: string) {
    const state = current();
    if (disposed || state.phase !== "ready" || state.task.phase !== "idle") {
      return;
    }
    const previous = state.status.previous.find((old) => old.generation === generation);
    if (generation !== undefined && !previous) {
      return;
    }
    await run(state.status, previous);
  }

  function cancel() {
    const state = current();
    if (state.phase !== "ready") {
      return;
    }
    switch (state.task.phase) {
      case "review":
      case "release-error":
        return release(state.task.operationId);
      case "choosing":
      case "preparing":
      case "validating":
      case "sealing":
        task({ phase: "cancelling" });
        controller?.abort();
    }
  }

  async function commit(operationId: string, confirmEmpty: boolean) {
    const state = current();
    if (
      disposed ||
      state.phase !== "ready" ||
      state.task.phase !== "review" ||
      state.task.operationId !== operationId ||
      confirmEmpty !== (state.task.preview.materialCount === 0)
    ) {
      return;
    }
    const { preview } = state.task;
    task({ phase: "committing" });
    try {
      const receipt = await bridge.commit(operationId, preview, confirmEmpty);
      task({ phase: "committed", receipt });
    } catch (cause) {
      // 已发出的提交一律先查持久结果。即使调用超时也不能取消、重发或选用另一份库。
      task({ phase: "pending", operationId, preview, message: failure(cause) });
    }
  }

  async function query() {
    const state = current();
    if (disposed || state.phase !== "ready" || state.task.phase !== "pending") {
      return;
    }
    const { operationId, preview, message } = state.task;
    task({ phase: "querying", operationId, preview, message });
    try {
      const receipt = await bridge.result(operationId);
      if (disposed) {
        return;
      }
      if (!receipt) {
        await release(operationId, "已核实本次未切换，原状态已保留。请重新预检后再确认。");
      } else if (receipt.generation === preview.generation && receipt.kind === preview.kind) {
        task({ phase: "committed", receipt });
      } else {
        throw new BackupFailure("RECOVERY_REQUIRED");
      }
    } catch (cause) {
      task({ phase: "pending", operationId, preview, message: failure(cause) });
    }
  }

  async function leave() {
    const state = current();
    if (disposed || state.phase !== "ready") {
      return;
    }
    if (
      state.task.phase !== "committed" &&
      (state.task.phase !== "idle" || state.status.active.kind !== "normal")
    ) {
      return;
    }
    task({ phase: "leaving" });
    try {
      await bridge.leave();
    } catch {
      task({ ...state.task, error: "无法重启。请保留所有目录，退出后重新打开 PageLoop。" });
    }
  }

  function start() {
    void readStatus();
    return () => {
      disposed = true;
      void cancel();
    };
  }

  return { start, useRecoveryState, refresh, choose, cancel, commit, query, leave };
}

export type Recovery = ReturnType<typeof createRecovery>;
