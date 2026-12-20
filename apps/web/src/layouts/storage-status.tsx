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
import { persistence, useStorageState } from "../persistence/persistence";
import { useStudyStore } from "../state/study-store";
import { ErrorBoundary } from "./error-boundary";

export function StorageGate({ children }: { children: ReactNode }) {
  const startup = useStorageState(
    ({ status }) => status.phase === "loading" || status.phase === "load-error",
  );
  const browser = useStorageState(({ status }) => status.phase === "browser");
  const content = startup ? <LibraryStartup /> : children;
  // 启动页和路由共用应用级边界。关窗保护独立挂载，重试应用时仍使用原保存队列。
  return (
    <>
      <ErrorBoundary title="暂时无法显示应用" retryLabel="重试应用" actions={<SaveRecovery />}>
        {content}
      </ErrorBoundary>
      {!browser && <CloseConfirmation />}
    </>
  );
}

// StorageNotice 自身也可能渲染失败，兜底界面只依赖保存状态和原队列的重试入口。
function SaveRecovery() {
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

// 关窗等待期间整个窗口处于 inert 状态。若原输入框已卸载，错误边界只能在解除锁定后接收焦点。
function restoreCloseFocus(previous: HTMLElement | null) {
  // 弹窗卸载后才会回焦。用户已选中其他控件时，保留新焦点，避免回车误触原按钮。
  if (document.activeElement && document.activeElement !== document.body) {
    return;
  }
  const target =
    previous?.isConnected && previous !== document.body
      ? previous
      : document.querySelector<HTMLButtonElement>("[data-error-retry]");
  target?.focus({ preventScroll: true });
}

function CloseConfirmation() {
  const closing = useStorageState((state) => state.closing);
  const error = useStorageState((state) => state.closeError);
  const phase = useStorageState((state) => state.status.phase);
  const unsaved = phase === "save-error" || phase === "conflict";
  const draftWarning = closing === "draft-close" || closing === "draft-reload";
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
        restoreCloseFocus(returnFocus.current);
        returnFocus.current = null;
      }
    };
  }, [closing]);
  return (
    <Dialog open={closing === "confirm" || draftWarning} onOpenChange={persistence.cancelClose}>
      <DialogContent
        size="sm"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (closing === "idle") {
            restoreCloseFocus(returnFocus.current);
            returnFocus.current = null;
          }
        }}
      >
        {draftWarning ? (
          <DraftWarning reload={closing === "draft-reload"} />
        ) : (
          <>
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
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function DraftWarning({ reload }: { reload: boolean }) {
  return (
    <>
      <DialogTitle>还有笔记草稿未保存</DialogTitle>
      <DialogDescription>
        {reload ? "刷新" : "退出"}
        后，本窗口所有教材的笔记草稿都会丢失。你可以回到「读书笔记」中继续编辑并保存。
      </DialogDescription>
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={persistence.cancelClose}>
          继续使用
        </Button>
        <Button type="button" variant="danger" onClick={persistence.discardDrafts}>
          放弃笔记草稿并{reload ? "刷新" : "退出"}
        </Button>
      </DialogFooter>
    </>
  );
}

export function SaveIndicator() {
  const phase = useStorageState((state) => state.status.phase);
  const drafts = useStudyStore((state) => Object.keys(state.noteDrafts).length > 0);
  if (drafts && phase !== "saving") {
    return (
      <span className="text-brand-accent text-xxs shrink-0 max-sm:sr-only" role="status">
        笔记草稿未保存
      </span>
    );
  }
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
