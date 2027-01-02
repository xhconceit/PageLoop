import { useLayoutEffect } from "react";
import { matchRoutes, useLocation, useNavigationType } from "react-router";
import { paths } from "../../config/paths";
import { persistence } from "../../data/persistence/persistence";
import { useReaderId } from "../../shared/hooks/use-reader-id";
import { parseReaderEntry } from "../../shared/study/reader-entry";
import { useOpenMaterial } from "./use-open-material";

export function useReadingSession() {
  const materialId = useReaderId();
  const { state } = useLocation();
  const navigationType = useNavigationType();
  const entry = materialId === null ? undefined : parseReaderEntry(state, materialId);
  const target = useOpenMaterial({
    materialId,
    source: navigationType === "PUSH" ? "library" : "history",
    question: entry?.question,
  });

  useLayoutEffect(() => {
    // 切书时由存储层保留新教材，并在旧教材保存完成后释放正文。
    persistence.keepMaterial(materialId);
    return () => {
      // 卸载时 Hook 里仍是旧地址。用浏览器当前地址判断是否离开阅读页，避免重试时释放正文。
      if (!matchRoutes([paths.reader], window.location.pathname)) {
        persistence.keepMaterial(null);
      }
    };
  }, [materialId]);

  return { materialId, target, initialPanel: entry?.panel };
}
