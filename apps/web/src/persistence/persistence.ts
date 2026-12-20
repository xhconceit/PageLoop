import { getDesktopStorage, type LibraryStorage, type RecoveryReceipt } from "@pageloop/storage";
import { create } from "zustand";
import { useStudyStore } from "../state/study-store";
import {
  type BackupState,
  backupBlocksEditing,
  backupBlocksLeave,
  createBackupFlow,
} from "./backup/backup-export";
import { createRestorePreflight, type PreflightState } from "./backup/restore-preflight";
import { readSnapshot } from "./library-snapshot";
import { createSaveQueue, type SaveStatus, storageError } from "./save-queue";

type Status =
  | { phase: "browser" | "loading" }
  | { phase: "ready"; recovered?: RecoveryReceipt["kind"] }
  | { phase: "load-error"; message: string }
  | SaveStatus;
type NoteDrafts = ReturnType<typeof useStudyStore.getState>["noteDrafts"];
type LeaveAction = "close" | "discard" | "reload" | "maintenance";
type PersistenceState = {
  status: Status;
  backup: BackupState;
  preflight: PreflightState;
  quizImports: number;
  closing: "idle" | "pending" | "confirm" | "draft-close" | "draft-reload";
  closeError: string | null;
  reloadError: string | null;
  maintenanceError: string | null;
};

export function canPreflight({ backup, closing, quizImports, status }: PersistenceState) {
  return (
    backup.phase === "idle" &&
    closing === "idle" &&
    quizImports === 0 &&
    (status.phase === "ready" || status.phase === "saved")
  );
}

function blocksLeave({ backup, preflight }: PersistenceState) {
  return backupBlocksLeave(backup) || preflight.phase !== "idle";
}

export function createPersistence(
  storage: LibraryStorage | null,
  study: Pick<typeof useStudyStore, "getState" | "subscribe">,
) {
  const useStatus = create<PersistenceState>(() => ({
    status: { phase: storage ? "loading" : "browser" },
    backup: { phase: "idle" },
    preflight: { phase: "idle" },
    quizImports: 0,
    closing: "idle",
    closeError: null,
    reloadError: null,
    maintenanceError: null,
  }));
  let queue: ReturnType<typeof createSaveQueue> | undefined;
  let unsubscribe: (() => void) | undefined;
  let disposed = false;
  let loading = false;
  let finishing = false;

  const backup =
    storage?.backup &&
    createBackupFlow(storage.backup, {
      writer: () => {
        const { closing, quizImports, preflight } = useStatus.getState();
        return closing === "idle" && quizImports === 0 && preflight.phase === "idle"
          ? queue
          : undefined;
      },
      current: () => useStatus.getState().backup,
      report: (state) => useStatus.setState({ backup: state }),
    });

  const preflight =
    storage?.preflight &&
    createRestorePreflight(storage.preflight, {
      target: () =>
        canPreflight(useStatus.getState()) && queue && !queue.hasChanges()
          ? queue.confirmedPoint()
          : undefined,
      current: () => useStatus.getState().preflight,
      report: (state) => useStatus.setState({ preflight: state }),
    });

  // 导入表单内的操作由模态框隔离。资料卡上的题库读取会在后台提交，直到结束或取消前都不能开始备份。
  function beginQuizImport(signal: AbortSignal) {
    const state = useStatus.getState();
    if (
      disposed ||
      signal.aborted ||
      state.closing !== "idle" ||
      state.preflight.phase !== "idle" ||
      backupBlocksEditing(state.backup)
    ) {
      return;
    }
    let finished = false;
    function finishImport() {
      signal.removeEventListener("abort", finishImport);
      if (!finished && !disposed) {
        finished = true;
        useStatus.setState(({ quizImports }) => ({ quizImports: quizImports - 1 }));
      }
    }
    signal.addEventListener("abort", finishImport, { once: true });
    useStatus.setState(({ quizImports }) => ({ quizImports: quizImports + 1 }));
    return finishImport;
  }

  function report(status: Status) {
    useStatus.setState({ status, reloadError: null, maintenanceError: null });
  }

  function stopWriter() {
    unsubscribe?.();
    unsubscribe = undefined;
    queue?.dispose();
    queue = undefined;
  }

  async function loadSession(target: LibraryStorage) {
    const snapshot = await readSnapshot(target);
    if (disposed) {
      return;
    }
    const receipt = await target.ready();
    if (disposed) {
      return;
    }
    if (receipt && receipt.generation !== snapshot.library.generation) {
      throw new Error("切换记录与打开的资料库不一致，请保留所有资料并进入恢复维护。");
    }
    const writer = createSaveQueue(target, snapshot, report);
    queue = writer;
    let editing = false;
    unsubscribe = study.subscribe((state) => {
      // 初始化期间即使收到迟到的旧回调，也不能排入新代队列或提前开放编辑。
      if (editing) {
        writer.enqueue(state);
      }
    });
    if (receipt) {
      // 只有全量重开、业务试读和唯一的保存队列都就绪，才签收这一代的切换结果。
      await target.acknowledgeRecovery(receipt);
    }
    if (!disposed) {
      study.getState().restoreLibrary(snapshot.state);
      editing = true;
      report(receipt ? { phase: "ready", recovered: receipt.kind } : { phase: "ready" });
    }
  }

  async function restore() {
    if (!storage || loading || queue || disposed || useStatus.getState().closing !== "idle") {
      return;
    }
    loading = true;
    report({ phase: "loading" });
    try {
      await loadSession(storage);
    } catch (cause) {
      if (!disposed) {
        stopWriter();
        report({ phase: "load-error", message: storageError(cause) });
      }
    } finally {
      loading = false;
    }
  }

  function retry() {
    if (queue) {
      void queue.flush().catch(() => {
        // 队列已报告具体错误，并保留待确认的原请求。
      });
    } else {
      void restore();
    }
  }

  function leaveFailed(action: LeaveAction, cause: unknown) {
    if (disposed) {
      return;
    }
    if (action === "maintenance") {
      // 维护没有放弃本地修改的出口，未保存的内容仍由原队列持有。
      useStatus.setState({
        closing: "idle",
        maintenanceError: queue?.hasChanges() ? null : storageError(cause),
      });
      return;
    }
    if (action === "reload") {
      // 重新加载失败不改变已经收到的保存回执。写入失败由队列单独显示。
      useStatus.setState({
        closing: "idle",
        reloadError: queue?.hasChanges() ? null : storageError(cause),
      });
      return;
    }
    useStatus.setState({ closing: "confirm", closeError: storageError(cause) });
  }

  function hasDrafts() {
    return Object.keys(study.getState().noteDrafts).length > 0;
  }

  function protectDrafts(action: LeaveAction) {
    if (action === "discard" || !hasDrafts()) {
      return false;
    }
    if (action === "maintenance") {
      throw new Error("请先在「读书笔记」中保存或取消笔记草稿。");
    }
    useStatus.setState({ closing: action === "reload" ? "draft-reload" : "draft-close" });
    return true;
  }

  async function finish(
    target: LibraryStorage,
    action: LeaveAction,
    approvedDrafts?: NoteDrafts,
  ): Promise<void> {
    if (action !== "discard") {
      await queue?.flush();
    }
    if (disposed) {
      return;
    }
    // 回执会通知其他订阅者，通知期间也可能产生新的编辑。最后检查和发出退出命令之间不能让出执行权。
    if (action !== "discard" && queue?.hasChanges()) {
      return finish(target, action, approvedDrafts);
    }
    // 草稿不写入资料库。确认只对当时那份草稿有效，且不能跳过其他记录的保存。
    if (approvedDrafts !== study.getState().noteDrafts && protectDrafts(action)) {
      return;
    }
    finishing = true;
    return completeLeave(target, action);
  }

  async function completeLeave(target: LibraryStorage, action: LeaveAction) {
    if (action === "maintenance") {
      if (!target.enterMaintenance) {
        throw new Error("请重新启动桌面应用后再进入维护。");
      }
      await target.enterMaintenance();
    } else if (action === "reload") {
      await target.reload();
    } else {
      await target.close();
    }
  }

  async function enterMaintenance() {
    const {
      status,
      closing,
      quizImports,
      backup: exportTask,
      preflight: task,
    } = useStatus.getState();
    if (
      !storage?.enterMaintenance ||
      disposed ||
      closing !== "idle" ||
      quizImports !== 0 ||
      exportTask.phase !== "idle" ||
      (task.phase !== "prompt" && task.phase !== "complete" && task.phase !== "idle") ||
      (!queue && status.phase !== "load-error")
    ) {
      return;
    }
    useStatus.setState({ closing: "pending", maintenanceError: null, reloadError: null });
    try {
      // 普通窗口的试读授权不能带到维护进程。原任务释放失败时只能重试释放。
      await preflight?.cancel();
      if (disposed) {
        return;
      }
      if (useStatus.getState().preflight.phase !== "idle") {
        useStatus.setState({ closing: "idle" });
        return;
      }
      await finish(storage, "maintenance");
    } catch (cause) {
      finishing = false;
      leaveFailed("maintenance", cause);
    }
  }

  async function leave(action: LeaveAction, approvedDrafts?: NoteDrafts) {
    const state = useStatus.getState();
    if (
      !storage ||
      disposed ||
      blocksLeave(state) ||
      state.closing === "pending" ||
      (action === "discard" && state.closing !== "confirm")
    ) {
      return;
    }
    useStatus.setState({ closing: "pending", closeError: null, reloadError: null });
    try {
      await finish(storage, action, approvedDrafts);
    } catch (cause) {
      finishing = false;
      leaveFailed(action, cause);
    }
  }

  function requestClose() {
    if (useStatus.getState().closing === "idle") {
      void leave("close");
    }
  }

  function requestReload() {
    if (useStatus.getState().closing === "idle" && queue) {
      void leave("reload");
    }
  }

  function preventReload(event: BeforeUnloadEvent) {
    if (!finishing && (hasDrafts() || queue?.hasChanges() || blocksLeave(useStatus.getState()))) {
      event.preventDefault();
    }
  }

  function start() {
    window.addEventListener("beforeunload", preventReload);
    if (storage) {
      window.addEventListener("pageloop-close", requestClose);
      window.addEventListener("pageloop-reload", requestReload);
      void restore();
    }
    return () => {
      disposed = true;
      backup?.dispose();
      preflight?.dispose();
      stopWriter();
      window.removeEventListener("pageloop-close", requestClose);
      window.removeEventListener("pageloop-reload", requestReload);
      window.removeEventListener("beforeunload", preventReload);
    };
  }

  return {
    start,
    useStatus,
    backup,
    preflight,
    enterMaintenance,
    beginQuizImport,
    retry,
    close: (discard: boolean) => leave(discard ? "discard" : "close"),
    requestReload,
    discardDrafts() {
      const { closing } = useStatus.getState();
      if (closing === "draft-close" || closing === "draft-reload") {
        void leave(closing === "draft-close" ? "close" : "reload", study.getState().noteDrafts);
      }
    },
    cancelClose() {
      const { closing } = useStatus.getState();
      if (closing === "confirm" || closing === "draft-close" || closing === "draft-reload") {
        useStatus.setState({ closing: "idle", closeError: null });
      }
    },
  };
}

export const persistence = createPersistence(getDesktopStorage(), useStudyStore);
export const useStorageState = persistence.useStatus;
