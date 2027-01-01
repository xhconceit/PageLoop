import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import App from "./App";
import { StorageGate } from "./layouts/storage-status";
import { persistence } from "./persistence/persistence";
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
