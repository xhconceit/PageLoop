import { Button } from "@pageloop/ui/components/button";
import { type ComponentType, useLayoutEffect } from "react";
import { Link, Navigate, Route, Routes, useParams } from "react-router";
import { LibraryPage } from "./features/library/library-page";
import { usePageModule } from "./hooks/use-page-module";
import { AppShell } from "./layouts/app-shell";
import { ErrorBoundary } from "./layouts/error-boundary";
import { readerPath, readerRoute } from "./materials/reading-route";
import { recentMaterialId } from "./state/selectors";
import { useStudyStore } from "./state/study-store";

const loadReader = () => import("./features/reader/reader-page");
const loadExamples = () => import("@pageloop/ui/pages/component-examples");

function DeferredPage({
  load,
  name,
}: {
  load: () => Promise<{ default: ComponentType }>;
  name: string;
}) {
  const Page = usePageModule(load)?.default;
  return Page ? (
    <Page />
  ) : (
    <p role="status" className="p-6 text-sm">
      正在加载{name}…
    </p>
  );
}

function ReaderRoute() {
  const { materialId } = useParams();
  const id = useStudyStore((state) =>
    materialId === undefined
      ? recentMaterialId(state)
      : (state.materials.find((item) => String(item.id) === materialId)?.id ?? null),
  );
  const currentId = useStudyStore((state) => state.currentMaterialId);
  const openMaterial = useStudyStore((state) => state.openMaterial);
  // 直接访问和浏览器前进、后退不经过资料卡。挂载正文和练习前先对齐读写目标。
  useLayoutEffect(() => {
    if (materialId !== undefined && id !== null && id !== currentId) {
      openMaterial(id, "history");
    }
  }, [materialId, id, currentId, openMaterial]);

  if (id === null) {
    return <Navigate to="/" replace />;
  }
  if (materialId === undefined) {
    return <Navigate to={readerPath(id)} replace />;
  }
  if (currentId !== id) {
    return null;
  }
  return (
    <ErrorBoundary key={id} inShell title="暂时无法显示阅读页" retryLabel="重试页面">
      <DeferredPage load={loadReader} name="阅读页" />
    </ErrorBoundary>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route
          index
          element={
            <ErrorBoundary key="library" inShell title="暂时无法显示资料库" retryLabel="重试页面">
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
            <DeferredPage load={loadExamples} name="组件示例" />
          </ErrorBoundary>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
