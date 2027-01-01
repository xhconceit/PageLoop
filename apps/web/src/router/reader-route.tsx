import { useLayoutEffect } from "react";
import { Navigate, useLocation, useNavigationType, useParams } from "react-router";
import ReaderPage from "../features/reader/reader-page";
import { ErrorBoundary } from "../layouts/error-boundary";
import { useStudyStore } from "../state/study-store";
import { MaterialLoader } from "../study/material-loader";
import { libraryPath } from "./paths";
import { parseReaderEntry } from "./reader-navigation";

export function ReaderRoute() {
  const { materialId } = useParams();
  const target = useStudyStore((state) => {
    const item = state.materials.find((material) => String(material.id) === materialId);
    return item?.book === null ? item : item?.id;
  });
  const id = typeof target === "number" ? target : undefined;
  const currentId = useStudyStore((state) => state.currentMaterialId);
  const action = useNavigationType();
  const location = useLocation();
  const entry = id === undefined ? undefined : parseReaderEntry(location.state, id);
  const question = entry?.panel === "practice" ? entry.question : undefined;
  // 加载成功后再更新最近打开顺序。前进和后退只对齐阅读目标，不重复执行跳题。
  useLayoutEffect(() => {
    if (id === undefined) {
      return;
    }
    const { openMaterial, jumpToQuestion } = useStudyStore.getState();
    openMaterial(id, action === "PUSH" ? "library" : "history");
    if (action === "PUSH" && question !== undefined) {
      jumpToQuestion(question);
    }
  }, [id, action, question]);

  if (target === undefined) {
    return <Navigate to={libraryPath} replace />;
  }
  if (typeof target !== "number") {
    return <MaterialLoader key={target.id} entry={target} />;
  }
  if (currentId !== id) {
    return null;
  }
  return (
    <ErrorBoundary key={id} inShell title="暂时无法显示阅读页" retryLabel="重试页面">
      <ReaderPage initialPanel={entry?.panel} />
    </ErrorBoundary>
  );
}
