import {
  type BackupExport,
  BackupFailure,
  type BackupSummary,
  RevisionConflict,
} from "@pageloop/storage";
import type { createSaveQueue } from "../reader/save-queue";
import { matchesPreview, validateTrial } from "./backup-trial";

type Candidate = { operationId: string; summary: BackupSummary };
export type BackupState =
  | { phase: "idle" | "confirm" | "choosing" | "preparing" | "validating" | "cancelling" }
  | ({ phase: "review" | "publishing" | "pending" } & Candidate)
  | { phase: "complete" | "recovered"; summary: BackupSummary; acknowledged: boolean }
  | { phase: "failed" | "uncertain"; message: string };

type Writer = Pick<ReturnType<typeof createSaveQueue>, "flush" | "hasChanges" | "confirmedPoint">;

export function backupBlocksLeave({ phase }: BackupState) {
  return (
    phase !== "idle" &&
    phase !== "failed" &&
    phase !== "complete" &&
    phase !== "recovered" &&
    phase !== "uncertain"
  );
}

export function backupBlocksEditing({ phase }: BackupState) {
  return phase === "confirm" || phase === "choosing" || phase === "preparing";
}

async function capture(
  bridge: BackupExport,
  queue: Writer,
  operationId: string,
  signal: AbortSignal,
): Promise<BackupSummary> {
  await queue.flush();
  signal.throwIfAborted();
  // 保存回执会触发订阅。最后一次检查和发出快照命令之间不能插入异步操作。
  if (queue.hasChanges()) {
    return capture(bridge, queue, operationId, signal);
  }
  const { generation, revision, materialCount } = queue.confirmedPoint();
  const summary = await bridge.prepare(operationId, generation, revision);
  if (
    summary.sourceGeneration !== generation ||
    summary.sourceRevision !== revision ||
    summary.materialCount !== materialCount
  ) {
    throw new Error("快照与已保存记录不一致");
  }
  return summary;
}

function prepareFailure(cause: unknown, signal: AbortSignal): BackupState {
  if (cause instanceof BackupFailure && cause.code === "UNCERTAIN") {
    return { phase: "uncertain", message: cause.message };
  }
  if (signal.aborted) {
    return { phase: "idle" };
  }
  const message =
    cause instanceof BackupFailure || cause instanceof RevisionConflict
      ? cause.message
      : "未能保存或校验完整资料。请核对学习记录、原件和可用空间后重试。";
  return { phase: "failed", message };
}

type Session = {
  writer: () => Writer | undefined;
  current: () => BackupState;
  report: (state: BackupState) => void;
};

// 任务与窗口的保存队列同寿命。页面切换不重启试读，用户确认后只能查询同一次发布。
export function createBackupFlow(bridge: BackupExport, session: Session) {
  let disposed = false;
  let controller: AbortController | undefined;

  function report(state: BackupState) {
    if (!disposed) {
      session.report(state);
    }
  }

  async function release(operationId: string, next: BackupState) {
    report({ phase: "cancelling" });
    try {
      await bridge.cancel(operationId);
      report(next);
    } catch {
      report({
        phase: "uncertain",
        message: "未能确认备份任务已结束。请保留所选目录中的文件，重新打开应用后核对。",
      });
    }
  }

  function open() {
    if (!disposed && session.current().phase === "idle" && session.writer()) {
      report({ phase: "confirm" });
    }
  }

  async function finish(phase: "complete" | "recovered", summary: BackupSummary) {
    if (disposed) {
      return;
    }
    try {
      await bridge.acknowledge(summary);
      report({ phase, summary, acknowledged: true });
    } catch {
      // 文件已发布。回执签收失败只会要求下次再核对，不能再次发布。
      report({ phase, summary, acknowledged: false });
    }
  }

  async function prepare() {
    const queue = session.writer();
    if (disposed || !queue || session.current().phase !== "confirm") {
      return;
    }
    controller = new AbortController();
    const { signal } = controller;
    let operationId: string | null = null;
    report({ phase: "choosing" });
    try {
      const choice = await bridge.choose();
      if (!choice) {
        report({ phase: "idle" });
        return;
      }
      if (typeof choice !== "string") {
        signal.throwIfAborted();
        await finish("recovered", choice);
        return;
      }
      operationId = choice;
      signal.throwIfAborted();
      report({ phase: "preparing" });
      const summary = await capture(bridge, queue, operationId, signal);
      signal.throwIfAborted();
      // 已取得独立副本，后续校验和预览不再阻止编辑。
      report({ phase: "validating" });
      await validateTrial(bridge.source(operationId), summary, signal);
      signal.throwIfAborted();
      report({ phase: "review", operationId, summary });
    } catch (cause) {
      const failure = prepareFailure(cause, signal);
      if (operationId) {
        await release(operationId, failure);
      } else {
        report(failure);
      }
    } finally {
      if (controller?.signal === signal) {
        controller = undefined;
      }
    }
  }

  async function publishFailure(cause: unknown, { operationId, summary }: Candidate) {
    // 未获知是否生效前禁止另选位置、重建快照或清理临时文件。
    if (!(cause instanceof BackupFailure) || cause.code === "PENDING") {
      report({ phase: "pending", operationId, summary });
    } else if (cause.code === "UNCERTAIN") {
      report({ phase: "uncertain", message: cause.message });
    } else {
      await release(operationId, { phase: "failed", message: cause.message });
    }
  }

  async function publish() {
    const state = session.current();
    if (disposed || (state.phase !== "review" && state.phase !== "pending")) {
      return;
    }
    const { operationId, summary } = state;
    report({ phase: "publishing", operationId, summary });
    try {
      const receipt = await bridge.publish(operationId);
      if (!matchesPreview(summary, receipt)) {
        report({ phase: "uncertain", message: "备份回执与预览不符，请保留文件并核对所选目录。" });
        return;
      }
      await finish("complete", receipt);
    } catch (cause) {
      await publishFailure(cause, state);
    }
  }

  async function cancel() {
    const state = session.current();
    if (state.phase === "review") {
      await release(state.operationId, { phase: "idle" });
    } else if (
      state.phase === "preparing" ||
      state.phase === "validating" ||
      state.phase === "choosing"
    ) {
      report({ phase: "cancelling" });
      controller?.abort();
    } else if (
      state.phase === "confirm" ||
      state.phase === "complete" ||
      state.phase === "recovered" ||
      state.phase === "failed"
    ) {
      report({ phase: "idle" });
    }
  }

  function dispose() {
    disposed = true;
    void cancel();
  }

  return { open, prepare, publish, cancel, dispose };
}
