import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import App from "./App";
import { persistence } from "./data/persistence/persistence";
import { StorageGate } from "./layouts/storage/storage-gate";
import "./index.css";

const container = document.getElementById("root");
if (!container) {
  throw new Error("Missing #root mount element");
}
const root = createRoot(container);

const stop = persistence.start();
root.render(
  <StrictMode>
    <StorageGate>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </StorageGate>
  </StrictMode>,
);

import.meta.hot?.dispose(() => {
  stop();
  root.unmount();
});
