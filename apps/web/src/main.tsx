import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

const root = document.getElementById("root");
if (!root) {
  throw new Error("Missing #root mount element");
}

const ComponentExamplesPage = lazy(() => import("@pageloop/ui/pages/component-examples"));
const isComponentGallery = /^\/components\/?$/.test(window.location.pathname);

createRoot(root).render(
  <StrictMode>
    {isComponentGallery ? (
      <Suspense fallback={null}>
        <ComponentExamplesPage />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
);
