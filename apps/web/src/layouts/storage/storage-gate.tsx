import { Banner } from "@pageloop/ui/components/banner";
import { Button } from "@pageloop/ui/components/button";
import type { ReactNode } from "react";
import { ErrorBoundary } from "../../components/error-boundary";
import { ErrorPage } from "../../components/error-page";
import { persistence, useStorageState } from "../../data/persistence/persistence";
import { CloseConfirmation } from "./close-confirmation";

export function StorageGate({ children }: { children: ReactNode }) {
  const startup = useStorageState(
    ({ status }) => status.phase === "loading" || status.phase === "load-error",
  );
  const browser = useStorageState(({ status }) => status.phase === "browser");
  const content = startup ? <LibraryStartup /> : children;
  // 启动页和路由共用应用级边界。关窗保护独立挂载，重试应用时仍使用原保存队列。
  return (
    <>
      <ErrorBoundary
        fallback={({ retry, retryRef }) => (
          <ErrorPage
            title="暂时无法显示应用"
            retryLabel="重试应用"
            onRetry={retry}
            retryRef={retryRef}
            actions={<SaveRetry />}
          />
        )}
      >
        {content}
      </ErrorBoundary>
      {!browser && <CloseConfirmation />}
    </>
  );
}

// StorageNotice 自身也可能渲染失败，兜底界面只依赖保存状态和原队列的重试入口。
function SaveRetry() {
  const phase = useStorageState(({ status }) => status.phase);
  if (phase !== "save-error" && phase !== "conflict") {
    return null;
  }
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2">
      学习记录尚未保存。
      {phase === "save-error" ? (
        <Button type="button" variant="secondary" onClick={persistence.retry}>
          重试保存
        </Button>
      ) : (
        "资料库已发生变化，请先核对其他窗口的学习记录。"
      )}
    </div>
  );
}

function LibraryStartup() {
  const status = useStorageState((state) => state.status);
  return (
    <main className="bg-background text-foreground grid min-h-dvh place-content-center gap-4 p-6 text-sm">
      {status.phase === "load-error" ? (
        <>
          <h1 className="text-lg font-semibold">暂时无法打开本地资料库</h1>
          <Banner variant="error">{status.message}</Banner>
          <p>已暂停自动保存，原有资料不会被空白记录覆盖。</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={persistence.retry}>
              重新读取
            </Button>
          </div>
        </>
      ) : (
        <p role="status">正在恢复学习记录…</p>
      )}
    </main>
  );
}
