import { getDesktopStorage, type LibraryStorage } from "@pageloop/storage";
import { create } from "zustand";
import { useStudyStore } from "../state/study-store";
import { browserEntry, readSnapshot } from "./library-snapshot";
import { createSaveQueue, type SaveStatus, storageError } from "./save-queue";

type Status =
  | { phase: "browser" | "loading" }
  | { phase: "ready" }
  | { phase: "load-error"; message: string }
  | SaveStatus;
type NoteDrafts = ReturnType<typeof useStudyStore.getState>["noteDrafts"];
type LeaveAction = "close" | "discard" | "reload";
type PersistenceState = {
  status: Status;
  closing: "idle" | "pending" | "confirm" | "draft-close" | "draft-reload";
  closeError: string | null;
  reloadError: string | null;
};

export function createPersistence(
  storage: LibraryStorage | null,
  study: Pick<typeof useStudyStore, "getState" | "setState" | "subscribe">,
) {
  const useStatus = create<PersistenceState>(() => ({
    status: { phase: storage ? "loading" : "browser" },
    closing: "idle",
    closeError: null,
    reloadError: null,
  }));
  let queue: ReturnType<typeof createSaveQueue> | undefined;
  let unsubscribe: (() => void) | undefined;
  let disposed = false;
  let loading = false;
  let finishing = false;

  let activeId: number | null = null;

  function release(id?: number) {
    const { materials } = study.getState();
    if (queue) {
      const released = queue.release(materials, id);
      if (released) {
        study.setState({ materials: released });
      }
    } else if (id !== undefined) {
      const index = materials.findIndex((entry) => entry.id === id);
      const item = materials[index];
      if (item?.book) {
        study.setState({ materials: materials.with(index, browserEntry(item)) });
      } else {
        item?.release();
      }
    }
  }

  function keepMaterial(id: number | null) {
    if (disposed || (storage && !queue) || id === activeId) {
      return;
    }
    const previous = activeId;
    activeId = id;
    if (id !== null) {
      queue?.retain(id);
    }
    if (previous !== null) {
      release(previous);
    }
  }

  function report(status: Status) {
    useStatus.setState({ status, reloadError: null });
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
    await target.ready();
    if (disposed) {
      return;
    }
    study.getState().restoreLibrary(snapshot.state);
    const writer = createSaveQueue(target, snapshot, report, release);
    queue = writer;
    unsubscribe = study.subscribe(writer.enqueue);
    report({ phase: "ready" });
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
    if (action === "reload") {
      await target.reload();
    } else {
      await target.close();
    }
  }

  async function leave(action: LeaveAction, approvedDrafts?: NoteDrafts) {
    const state = useStatus.getState();
    if (
      !storage ||
      disposed ||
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
    if (!finishing && (hasDrafts() || queue?.hasChanges())) {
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
      stopWriter();
      window.removeEventListener("pageloop-close", requestClose);
      window.removeEventListener("pageloop-reload", requestReload);
      window.removeEventListener("beforeunload", preventReload);
    };
  }

  return {
    start,
    keepMaterial,
    useStatus,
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
