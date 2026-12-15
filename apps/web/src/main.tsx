import { getDesktopRecovery } from "@pageloop/storage";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import App from "./App";
import { createRecovery } from "./features/backup/recovery";
import { RecoveryPage } from "./features/backup/recovery-page";
import { persistence } from "./features/reader/persistence";
import { StorageGate } from "./layouts/storage-status";
import "./index.css";

const root = document.getElementById("root");
if (!root) {
  throw new Error("Missing #root mount element");
}

// 由宿主决定进程用途。维护窗口完全跳过正式库加载和写入队列。
const bridge = getDesktopRecovery();
const maintenance = bridge ? createRecovery(bridge) : null;
const stopPersistence = (maintenance ?? persistence).start();
import.meta.hot?.dispose(stopPersistence);

createRoot(root).render(
  <StrictMode>
    {maintenance ? (
      <RecoveryPage session={maintenance} />
    ) : (
      <BrowserRouter>
        <StorageGate>
          <App />
        </StorageGate>
      </BrowserRouter>
    )}
  </StrictMode>,
);
