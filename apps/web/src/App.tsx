import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router";
import { ReaderPage } from "./features/reader/reader-page";

const ComponentExamplesPage = lazy(() => import("@pageloop/ui/pages/component-examples"));

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<ReaderPage />} />
      <Route path="/reader" element={<ReaderPage />} />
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
