import type { LibraryStorage } from "@pageloop/storage";
import { create, type StoreApi } from "zustand";
import type { StudyState } from "../state/study-types";
import { readSnapshot } from "./library-snapshot";
import { createMaterialRetention } from "./material-retention";
import { createSaveQueue, type SaveQueue, type SaveStatus, storageError } from "./save-queue";

type Status =
  | { phase: "browser" | "loading" }
  | { phase: "ready" }
  | { phase: "load-error"; message: string }
  | SaveStatus;

type PersistenceState = {
  status: Status;
  closing: "idle" | "pending" | "confirm" | "draft-close" | "draft-reload";
  closeError: string | null;
  reloadError: string | null;
};

export type StudyStore = Pick<StoreApi<StudyState>, "getState" | "setState" | "subscribe">;

export function createLibrarySession(storage: LibraryStorage | null, study: StudyStore) {
  const useStatus = create<PersistenceState>(() => ({
    status: { phase: storage ? "loading" : "browser" },
    closing: "idle",
    closeError: null,
    reloadError: null,
  }));
  const materials = createMaterialRetention(study);
  let queue: SaveQueue | undefined;
  let unsubscribe: (() => void) | undefined;
  let disposed = false;
  let loading = false;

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
    const writer: SaveQueue = createSaveQueue(target, snapshot, report, () =>
      materials.release(writer),
    );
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

  return {
    storage,
    useStatus,
    restore,
    retry,
    get noteDrafts() {
      return study.getState().noteDrafts;
    },
    get queue() {
      return queue;
    },
    get disposed() {
      return disposed;
    },
    keepMaterial(id: number | null) {
      if (!disposed && (!storage || queue)) {
        materials.keepMaterial(id, queue);
      }
    },
    dispose() {
      disposed = true;
      stopWriter();
    },
  };
}

export type LibrarySession = ReturnType<typeof createLibrarySession>;
