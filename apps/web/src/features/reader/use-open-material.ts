import { useLayoutEffect } from "react";
import { useShallow } from "zustand/react/shallow";
import type { UnopenedMaterial } from "../../data/state/material";
import { useStudyStore } from "../../data/state/study-store";

type OpenRequest = {
  materialId: number | null;
  source: "library" | "history";
  question: number | undefined;
};

type MaterialStatus =
  | { status: "missing" }
  | { status: "unopened"; material: UnopenedMaterial }
  | { status: "opening" | "ready" };

export function useOpenMaterial({ materialId, source, question }: OpenRequest) {
  const target = useStudyStore(
    useShallow((state): MaterialStatus => {
      const material = state.materials.find((item) => item.id === materialId);
      if (!material) {
        return { status: "missing" };
      }
      if (material.book === null) {
        return { status: "unopened", material };
      }
      return { status: state.currentMaterialId === materialId ? "ready" : "opening" };
    }),
  );

  // 先加载成功再更新最近打开顺序。浏览器前进、后退时保留最新的练习位置。
  const loadedId = target.status === "opening" || target.status === "ready" ? materialId : null;
  useLayoutEffect(() => {
    if (loadedId === null) {
      return;
    }
    const { openMaterial, jumpToQuestion } = useStudyStore.getState();
    openMaterial(loadedId, source);
    if (source === "library" && question !== undefined) {
      jumpToQuestion(question);
    }
  }, [loadedId, source, question]);

  return target;
}
