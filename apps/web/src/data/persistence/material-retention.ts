import type { StoreApi } from "zustand";
import type { StudyState } from "../state/study-types";
import { browserEntry } from "./lazy-material";
import type { SaveQueue } from "./save-queue";

export function createMaterialRetention(
  study: Pick<StoreApi<StudyState>, "getState" | "setState">,
) {
  let activeId: number | null = null;

  // 切书时只释放刚离开的教材，收到回执后再处理队列中等待释放的条目。
  function release(queue: SaveQueue | undefined, id?: number) {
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

  function keepMaterial(id: number | null, queue: SaveQueue | undefined) {
    if (id === activeId) {
      return;
    }
    const previous = activeId;
    activeId = id;
    if (id !== null) {
      queue?.retain(id);
    }
    if (previous !== null) {
      release(queue, previous);
    }
  }

  return { keepMaterial, release };
}
