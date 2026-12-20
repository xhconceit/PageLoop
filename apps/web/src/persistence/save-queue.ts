import { type LibraryStorage, RevisionConflict } from "@pageloop/storage";
import type { StudyData } from "../state/material";
import { prepareSave, type Snapshot } from "./library-snapshot";

export type SaveStatus =
  | { phase: "saving" | "saved" }
  | { phase: "save-error" | "conflict"; message: string };

export function storageError(cause: unknown) {
  if (cause instanceof Error) {
    return cause.message;
  }
  return typeof cause === "string" ? cause : "本地存储不可用，请检查磁盘空间和读写权限。";
}

export function createSaveQueue(
  storage: LibraryStorage,
  initial: Snapshot,
  report: (status: SaveStatus) => void,
) {
  let confirmed = initial;
  let latest = initial.state;
  const removals = new Set<number>();
  let pending: Awaited<ReturnType<typeof prepareSave>> = null;
  let running: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let blocked = false;
  let conflict: RevisionConflict | undefined;
  let disposed = false;

  async function drain(): Promise<void> {
    if (disposed) {
      return;
    }
    const target = latest;
    // 回执可能丢失。只有确认了上一笔，才能用下一版本处理等待期间的新编辑。
    const batch = pending ?? (await prepareSave(confirmed, target, removals));
    if (disposed) {
      return;
    }
    if (batch) {
      pending = batch;
      const revision = await storage.save(batch.request);
      confirmed = {
        library: {
          version: 1,
          generation: batch.request.generation,
          revision,
          nextMaterialId: batch.state.nextMaterialId,
          materials: batch.materials,
        },
        state: batch.state,
      };
      pending = null;
    } else {
      confirmed = { ...confirmed, state: target };
    }
    if (latest !== confirmed.state) {
      return drain();
    }
  }

  function flush(): Promise<void> {
    clearTimeout(timer);
    timer = undefined;
    if (running !== undefined) {
      return running;
    }
    if (conflict) {
      return Promise.reject(conflict);
    }
    if (disposed || (latest === confirmed.state && !pending)) {
      return Promise.resolve();
    }
    const retrying = blocked;
    blocked = false;
    running = Promise.resolve()
      .then(drain)
      .then(
        () => {
          running = undefined;
          if (!disposed && latest === confirmed.state) {
            removals.clear();
            report({ phase: "saved" });
          } else if (!disposed) {
            return flush();
          }
        },
        (cause: unknown) => {
          running = undefined;
          blocked = true;
          conflict = cause instanceof RevisionConflict ? cause : undefined;
          if (!disposed) {
            report({ phase: conflict ? "conflict" : "save-error", message: storageError(cause) });
          }
          throw cause;
        },
      );
    if (retrying) {
      report({ phase: "saving" });
    }
    return running;
  }

  function enqueue({ materials, nextMaterialId, lastRemovedId }: StudyData) {
    if (disposed || (materials === latest.materials && nextMaterialId === latest.nextMaterialId)) {
      return;
    }
    if (lastRemovedId !== null && lastRemovedId !== latest.lastRemovedId) {
      removals.add(lastRemovedId);
    }
    // 只保留保存所需的字段，避免待确认的请求一直持有笔记草稿和其他窗口状态。
    latest = { materials, nextMaterialId, lastRemovedId };
    if (running !== undefined || blocked || timer !== undefined) {
      return;
    }
    // 从首个变化计时，持续输入也会定期落盘。正常退出时无需等定时器。
    timer = setTimeout(() => {
      void flush().catch(() => {
        /* 失败已交给 report，保留原请求等待用户重试。 */
      });
    }, 250);
    report({ phase: "saving" });
  }

  return {
    enqueue,
    flush,
    hasChanges: () => latest !== confirmed.state || pending !== null,
    confirmedPoint() {
      const { generation, revision, nextMaterialId, materials } = confirmed.library;
      return { generation, revision, nextMaterialId, materialCount: materials.length };
    },
    dispose() {
      disposed = true;
      clearTimeout(timer);
    },
  };
}
