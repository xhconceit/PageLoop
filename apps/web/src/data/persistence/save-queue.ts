import { type LibraryStorage, RevisionConflict } from "@pageloop/storage";
import type { LibraryItem, StudyData } from "../state/material";
import { sameMaterial } from "./lazy-material";
import { type Snapshot, storedEntry } from "./library-snapshot";
import { prepareSave } from "./prepare-save";

export type SaveStatus =
  | { phase: "saving" | "saved" }
  | { phase: "save-error" | "conflict"; message: string };

export function storageError(cause: unknown) {
  if (cause instanceof Error) {
    return cause.message;
  }
  return typeof cause === "string" ? cause : "本地存储不可用，请检查磁盘空间和读写权限。";
}

// 最近打开顺序可能还未写入。位置不一致时再按资料编号查找。
function materialIndex({ materials }: StudyData, id: number, index: number) {
  return materials[index]?.id === id ? index : materials.findIndex((entry) => entry.id === id);
}

export type SaveQueue = ReturnType<typeof createSaveQueue>;

export function createSaveQueue(
  storage: LibraryStorage,
  initial: Snapshot,
  report: (status: SaveStatus) => void,
  onConfirmed?: () => void,
) {
  const read = storage.readAsset.bind(storage);
  // 队列独立持有各版本的清单引用，释放时只替换数组，不改 store 快照和已编码的请求。
  let confirmed = { ...initial, state: { ...initial.state } };
  let latest = confirmed.state;
  let writing: StudyData | undefined;
  const removals = new Set<number>();
  const deferred = new Set<number>();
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
    const target = pending?.state ?? latest;
    writing = target;
    // 回执可能丢失。只有确认了上一笔，才能用下一版本处理等待期间的新编辑。
    const batch = pending ?? (await prepareSave(confirmed, target, removals));
    if (disposed) {
      return;
    }
    if (batch) {
      pending = batch;
      const revision = await storage.save(batch.request);
      confirmed = {
        digests: confirmed.digests,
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
    writing = undefined;
    if (!disposed) {
      onConfirmed?.();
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
          writing = pending?.state;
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

  function enqueue(state: StudyData, previous: StudyData) {
    const { materials, nextMaterialId, lastRemovedId } = state;
    // 按需打开后 latest 仍可能持有旧清单。先比较相邻状态，避免每次输入笔记草稿都扫描清单。
    if (
      disposed ||
      (materials === previous.materials && nextMaterialId === previous.nextMaterialId) ||
      (materials === latest.materials && nextMaterialId === latest.nextMaterialId)
    ) {
      return;
    }
    if (
      nextMaterialId === latest.nextMaterialId &&
      materials.length === latest.materials.length &&
      materials.every((item, index) => sameMaterial(latest.materials[index], item))
    ) {
      return;
    }
    if (lastRemovedId !== null && lastRemovedId !== latest.lastRemovedId) {
      removals.add(lastRemovedId);
      deferred.delete(lastRemovedId);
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

  function hasChanges() {
    return latest !== confirmed.state || pending !== null;
  }

  function collectRelease(
    item: LibraryItem,
    index: number,
    replacements: Map<LibraryItem, LibraryItem>,
  ) {
    if (!item.book) {
      item.release();
      return;
    }
    const prior = materialIndex(confirmed.state, item.id, index);
    const entry = storedEntry(confirmed, read, item, prior);
    if (!entry) {
      deferred.add(item.id);
      return;
    }
    deferred.delete(item.id);
    replacements.set(item, entry);
  }

  function applyReplacements(
    materials: LibraryItem[],
    replacements: Map<LibraryItem, LibraryItem>,
  ) {
    // 仅重排的版本也可能引用正文。按对象替换，保留各自的顺序及后续编辑。
    const replace = (item: LibraryItem) => replacements.get(item) ?? item;
    if (confirmed.state !== latest) {
      confirmed.state.materials = confirmed.state.materials.map(replace);
    }
    if (writing && writing !== latest) {
      writing.materials = writing.materials.map(replace);
    }
    latest.materials = materials.map(replace);
    return latest.materials;
  }

  // 离开时只处理该本，收到回执时一次换回所有已保存且没有重新打开的条目。
  function release(materials: LibraryItem[], leaving?: number) {
    if (leaving === undefined && !deferred.size) {
      return;
    }
    const replacements = new Map<LibraryItem, LibraryItem>();
    if (leaving === undefined) {
      materials.forEach((item, index) => {
        if (deferred.has(item.id)) {
          collectRelease(item, index, replacements);
        }
      });
    } else {
      const index = materials.findIndex((entry) => entry.id === leaving);
      const item = materials[index];
      if (item) {
        collectRelease(item, index, replacements);
      }
    }
    if (replacements.size) {
      return applyReplacements(materials, replacements);
    }
  }

  return {
    enqueue,
    flush,
    release,
    retain(id: number) {
      deferred.delete(id);
    },
    hasChanges,
    dispose() {
      disposed = true;
      clearTimeout(timer);
    },
  };
}
