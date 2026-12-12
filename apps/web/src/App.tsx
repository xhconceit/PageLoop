import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router";
import { LibraryPage } from "./features/library/library-page";
import { ReaderPage } from "./features/reader/reader-page";
import { AppShell } from "./layouts/app-shell";

const ComponentExamplesPage = lazy(() => import("@pageloop/ui/pages/component-examples"));

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<LibraryPage />} />
        <Route path="reader" element={<ReaderPage />} />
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
