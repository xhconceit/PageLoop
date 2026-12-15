import { Banner } from "@pageloop/ui/components/banner";
import { Button } from "@pageloop/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@pageloop/ui/components/dialog";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { MaintenanceEntry } from "../features/backup/maintenance-entry";
import { persistence, useStorageState } from "../features/reader/persistence";

export function StorageGate({ children }: { children: ReactNode }) {
  const startup = useStorageState(
    ({ status }) => status.phase === "loading" || status.phase === "load-error",
  );
  const browser = useStorageState(({ status }) => status.phase === "browser");
  if (browser) {
    return children;
  }
  const content = startup ? <LibraryStartup /> : children;
  return (
    <>
      {content}
      <CloseConfirmation />
    </>
  );
}

function LibraryStartup() {
  const status = useStorageState((state) => state.status);
  const maintenanceError = useStorageState((state) => state.maintenanceError);
  return (
    <main className="bg-background text-foreground grid min-h-dvh place-content-center gap-4 p-6 text-sm">
      {status.phase === "load-error" ? (
        <>
          <h1 className="text-lg font-semibold">暂时无法打开本地资料库</h1>
          <Banner variant="error">{status.message}</Banner>
          <p>已暂停自动保存，原有资料不会被空白记录覆盖。</p>
          {maintenanceError ? <Banner variant="error">{maintenanceError}</Banner> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={persistence.retry}>
              重新读取
            </Button>
            <MaintenanceEntry />
          </div>
        </>
      ) : (
        <p role="status">正在恢复学习记录…</p>
      )}
    </main>
  );
}

export function StorageNotice() {
  const status = useStorageState((state) => state.status);
  const reloadError = useStorageState((state) => state.reloadError);
  const maintenanceError = useStorageState((state) => state.maintenanceError);
  if (maintenanceError) {
    return (
      <Banner variant="error" className="mx-4 mt-2 shrink-0">
        无法进入恢复维护。{maintenanceError}
      </Banner>
    );
  }
  if (reloadError) {
    return (
      <Banner variant="error" className="mx-4 mt-2 shrink-0">
        页面刷新失败。{reloadError}
        <Button type="button" variant="link" size="sm" onClick={persistence.requestReload}>
          重试刷新
        </Button>
      </Banner>
    );
  }
  if (status.phase === "ready" && status.recovered) {
    return (
      <Banner variant="success" className="mx-4 mt-2 shrink-0">
        {status.recovered === "rollback" ? "旧库回退成功" : "资料库恢复成功"}
        。已重新打开全部学习记录，可以继续学习。
      </Banner>
    );
  }
  if (status.phase !== "save-error" && status.phase !== "conflict") {
    return null;
  }
  return (
    <Banner variant="error" className="mx-4 mt-2 shrink-0">
      学习记录尚未保存。{status.message}
      {status.phase === "save-error" && (
        <Button type="button" variant="link" size="sm" onClick={persistence.retry}>
          重试保存
        </Button>
      )}
    </Banner>
  );
}

function CloseConfirmation() {
  const closing = useStorageState((state) => state.closing);
  const error = useStorageState((state) => state.closeError);
  const phase = useStorageState((state) => state.status.phase);
  const unsaved = phase === "save-error" || phase === "conflict";
  const returnFocus = useRef<HTMLElement | null>(null);
  // 关闭请求期间锁住整个窗口，包含通过 Portal 打开的抽屉，防止最后一笔提交后继续输入。
  useLayoutEffect(() => {
    if (closing !== "pending") {
      return;
    }
    if (!returnFocus.current && document.activeElement instanceof HTMLElement) {
      returnFocus.current = document.activeElement;
    }
    const wasInert = document.body.inert;
    document.body.inert = true;
    return () => {
      document.body.inert = wasInert;
      if (useStorageState.getState().closing === "idle") {
        returnFocus.current?.focus({ preventScroll: true });
        returnFocus.current = null;
      }
    };
  }, [closing]);
  return (
    <Dialog open={closing === "confirm"} onOpenChange={persistence.cancelClose}>
      <DialogContent
        size="sm"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (closing === "idle") {
            returnFocus.current?.focus({ preventScroll: true });
            returnFocus.current = null;
          }
        }}
      >
        <DialogTitle>{unsaved ? "仍有学习记录未确认保存" : "暂时无法退出"}</DialogTitle>
        <DialogDescription>
          {error} {unsaved ? "现在退出可能丢失最近的更改。" : null}
        </DialogDescription>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={persistence.cancelClose}>
            继续使用
          </Button>
          {phase !== "conflict" && (
            <Button type="button" onClick={() => void persistence.close(false)}>
              重试并退出
            </Button>
          )}
          {unsaved ? (
            <Button type="button" variant="danger" onClick={() => void persistence.close(true)}>
              放弃未保存的更改并退出
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SaveIndicator() {
  const phase = useStorageState((state) => state.status.phase);
  if (phase !== "saving" && phase !== "saved") {
    return null;
  }
  return (
    <span
      className="text-muted-foreground text-xxs shrink-0 font-normal max-sm:sr-only"
      role="status"
    >
      {phase === "saving" ? "正在保存…" : "已自动保存"}
    </span>
  );
}
