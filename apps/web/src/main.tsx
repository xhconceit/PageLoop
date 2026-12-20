import { isMaintenanceWindow } from "@pageloop/storage";
import { Button } from "@pageloop/ui/components/button";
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

function loadRecovery() {
  let disposed = false;
  let stop: (() => void) | undefined;
  root.render(
    <p role="status" className="p-6 text-sm">
      正在加载恢复维护页面…
    </p>,
  );
  void import("./features/backup/recovery-entry")
    .then(({ startRecovery }) => {
      if (!disposed) {
        stop = startRecovery(root);
      }
    })
    .catch(() => {
      if (!disposed) {
        root.render(
          <main className="bg-background text-foreground grid min-h-dvh place-content-center gap-4 p-6 text-sm">
            <p role="alert">无法加载恢复维护页面。请重新加载，或退出后重新打开维护窗口。</p>
            <Button type="button" onClick={() => window.location.reload()}>
              重新加载
            </Button>
          </main>,
        );
      }
    });
  return () => {
    disposed = true;
    stop?.();
  };
}

function startLibrary() {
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
  return stop;
}

// 仅由宿主决定窗口用途。维护代码加载失败也不能启动普通资料库。
const stop = isMaintenanceWindow() ? loadRecovery() : startLibrary();
import.meta.hot?.dispose(() => {
  stop();
  root.unmount();
});
