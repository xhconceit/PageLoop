import { Button } from "@pageloop/ui/components/button";
import { useEffect, useLayoutEffect, useState } from "react";
import {
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useMatch,
  useNavigationType,
  useParams,
} from "react-router";
import { LibraryPage } from "./features/library/library-page";
import ReaderPage from "./features/reader/reader-page";
import { AppShell } from "./layouts/app-shell";
import { ErrorBoundary } from "./layouts/error-boundary";
import { readerRoute } from "./materials/reading-route";
import { persistence } from "./persistence/persistence";
import { useStudyStore } from "./state/study-store";
import { MaterialLoader } from "./study/material-loader";

function ExamplesRoute() {
  const [page, setPage] = useState<typeof import("@pageloop/ui/pages/component-examples") | null>();
  // 每次挂载都发起导入，让错误边界重试时能重新请求失败的脚本。
  useEffect(() => {
    let active = true;
    void import("@pageloop/ui/pages/component-examples")
      .catch(() => null)
      .then((module) => {
        if (active) {
          setPage(module);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (page === null) {
    throw new Error("组件示例加载失败");
  }
  const Examples = page?.default;
  return Examples ? (
    <Examples />
  ) : (
    <p role="status" className="p-6 text-sm">
      正在加载组件示例…
    </p>
  );
}

function ReaderRoute() {
  const { materialId } = useParams();
  const target = useStudyStore((state) => {
    const item = state.materials.find((entry) => String(entry.id) === materialId);
    return item?.book === null ? item : item?.id;
  });
  const id = typeof target === "number" ? target : undefined;
  const currentId = useStudyStore((state) => state.currentMaterialId);
  const action = useNavigationType();
  const intent: unknown = useLocation().state;
  // 加载成功后再更新最近打开顺序。前进和后退只对齐阅读目标，不重复执行跳题。
  useLayoutEffect(() => {
    if (id === undefined) {
      return;
    }
    const { openMaterial, jumpToQuestion } = useStudyStore.getState();
    openMaterial(id, action === "PUSH" ? "library" : "history");
    if (
      action === "PUSH" &&
      intent &&
      typeof intent === "object" &&
      "practiceFor" in intent &&
      intent.practiceFor === id &&
      "question" in intent &&
      typeof intent.question === "number"
    ) {
      jumpToQuestion(intent.question);
    }
  }, [id, action, intent]);

  if (target === undefined) {
    return <Navigate to="/" replace />;
  }
  if (typeof target !== "number") {
    return <MaterialLoader key={target.id} entry={target} />;
  }
  if (currentId !== id) {
    return null;
  }
  return (
    <ErrorBoundary key={id} inShell title="暂时无法显示阅读页" retryLabel="重试页面">
      <ReaderPage />
    </ErrorBoundary>
  );
}

export default function App() {
  const readerId = useMatch(readerRoute)?.params.materialId;
  useLayoutEffect(() => {
    persistence.keepMaterial(readerId === undefined ? null : Number(readerId));
  }, [readerId]);

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route
          index
          element={
            <ErrorBoundary inShell title="暂时无法显示资料库" retryLabel="重试页面">
              <LibraryPage />
            </ErrorBoundary>
          }
        />
        <Route path={readerRoute} element={<ReaderRoute />} />
      </Route>
      <Route
        path="/components"
        element={
          <ErrorBoundary
            title="暂时无法显示组件示例"
            retryLabel="重试页面"
            actions={
              <Button asChild variant="secondary">
                <Link to="/">返回资料库</Link>
              </Button>
            }
          >
            <ExamplesRoute />
          </ErrorBoundary>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
