import { useLayoutEffect } from "react";
import { Navigate, Route, Routes, useMatch } from "react-router";
import { LibraryPage } from "../features/library/library-page";
import { AppShell } from "../layouts/app-shell";
import { ErrorBoundary } from "../layouts/error-boundary";
import { persistence } from "../persistence/persistence";
import { ExamplesRoute } from "./examples-route";
import { examplesPath, libraryPath, readerPattern } from "./paths";
import { ReaderRoute } from "./reader-route";

export function AppRoutes() {
  const readerId = useMatch(readerPattern)?.params.materialId;
  useLayoutEffect(() => {
    persistence.keepMaterial(readerId === undefined ? null : Number(readerId));
  }, [readerId]);

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route
          path={libraryPath}
          element={
            <ErrorBoundary inShell title="暂时无法显示资料库" retryLabel="重试页面">
              <LibraryPage />
            </ErrorBoundary>
          }
        />
        <Route path={readerPattern} element={<ReaderRoute />} />
      </Route>
      <Route path={examplesPath} element={<ExamplesRoute />} />
      <Route path="*" element={<Navigate to={libraryPath} replace />} />
    </Routes>
  );
}
