import { getDesktopRecovery } from "@pageloop/storage";
import { StrictMode } from "react";
import type { Root } from "react-dom/client";
import { ErrorBoundary } from "../../layouts/error-boundary";
import { createRecovery } from "../../persistence/backup/recovery";
import { RecoveryPage } from "./recovery-page";

export function startRecovery(root: Root) {
  const bridge = getDesktopRecovery();
  if (!bridge) {
    throw new Error("当前窗口无法启动恢复维护。");
  }
  const session = createRecovery(bridge);
  const stop = session.start();
  root.render(
    <StrictMode>
      <ErrorBoundary title="暂时无法显示恢复维护页面" retryLabel="重试页面">
        <RecoveryPage session={session} />
      </ErrorBoundary>
    </StrictMode>,
  );
  return stop;
}
