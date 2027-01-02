import { Navigate, Route, Routes } from "react-router";
import { paths } from "../config/paths";
import { AppShell } from "../layouts/app-shell";
import { ExamplesPage } from "../pages/examples-page";
import { LibraryPage } from "../pages/library-page";
import { ReaderPage } from "../pages/reader-page";

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path={paths.library.path} element={<LibraryPage />} />
        <Route path={paths.reader.path} element={<ReaderPage />} />
      </Route>
      <Route path={paths.examples.path} element={<ExamplesPage />} />
      <Route path="*" element={<Navigate to={paths.library.getHref()} replace />} />
    </Routes>
  );
}
