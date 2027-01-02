import { Button } from "@pageloop/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@pageloop/ui/components/dialog";
import { useLayoutEffect, useRef } from "react";
import { persistence, useStorageState } from "../../data/persistence/persistence";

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

export function CloseConfirmation() {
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
