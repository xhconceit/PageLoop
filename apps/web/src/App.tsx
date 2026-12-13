import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router";
import { LibraryPage } from "./features/library/library-page";
import { AppShell } from "./layouts/app-shell";

const ReaderPage = lazy(() => import("./features/reader/reader-page"));
const ComponentExamplesPage = lazy(() => import("@pageloop/ui/pages/component-examples"));

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<LibraryPage />} />
        <Route
          path="reader"
          element={
            <Suspense fallback={null}>
              <ReaderPage />
            </Suspense>
          }
        />
      </Route>
      <Route
        path="/components"
        element={
          <Suspense fallback={null}>
            <ComponentExamplesPage />
          </Suspense>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
