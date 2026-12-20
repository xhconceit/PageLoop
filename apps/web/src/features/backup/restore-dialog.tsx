import { Banner } from "@pageloop/ui/components/banner";
import { Button } from "@pageloop/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@pageloop/ui/components/dialog";
import { useRef, useState } from "react";
import type { PreflightState } from "../../persistence/backup/restore-preflight";
import { canPreflight, persistence, useStorageState } from "../../persistence/persistence";
import { BackupDialogContent } from "./backup-dialog-content";
import { MaintenanceConfirmation } from "./maintenance-entry";
import { SnapshotDetails } from "./snapshot-details";

const pending = {
  choosing: "请选择要检查的 ZIP 备份文件。",
  preparing: "正在校验备份并重建独立资料库…",
  validating: "正在逐本试读教材、题库和学习记录…",
  sealing: "正在复核备份、独立资料库和当前版本…",
  cancelling: "正在结束预检…",
};

function PreflightStatus({ state }: { state: PreflightState }) {
  switch (state.phase) {
    case "idle":
    case "prompt":
      return (
        <p>
          选择 PageLoop 导出的 ZIP
          文件。预检会在本机暂存明文副本，异常中断后可能保留。请仅使用来源可信的备份。
        </p>
      );
    case "complete":
      return (
        <div className="space-y-3">
          <Banner variant="success">恢复预检通过。当前资料库未更改。</Banner>
          <SnapshotDetails summary={state.preview} />
          <p className="tabular-nums">
            当前库版本 {state.preview.targetRevision}，下一编号 {state.preview.targetNextMaterialId}
            。 独立库版本 {state.preview.revision}，下一编号 {state.preview.nextMaterialId}。
          </p>
        </div>
      );
    case "failed":
      return <Banner variant="error">预检未通过。{state.message}当前资料库未更改。</Banner>;
    case "release-error":
      return (
        <Banner variant="error">
          无法确认预检任务已结束。当前资料库未更改，请重试关闭本次预检。
        </Banner>
      );
    case "choosing":
    case "preparing":
    case "validating":
    case "sealing":
    case "cancelling":
      return <p role="status">{pending[state.phase]}请暂勿关闭或刷新窗口。</p>;
  }
}

function dismissLabel(state: PreflightState) {
  if (state.phase === "complete" || state.phase === "failed") {
    return "关闭";
  }
  return state.phase === "release-error" ? "重试关闭" : "取消";
}

export function RestoreDialog() {
  const state = useStorageState((session) => session.preflight);
  const enabled = useStorageState(canPreflight);
  const dismiss = useRef<HTMLButtonElement>(null);
  const [confirming, setConfirming] = useState(false);
  const returnFocus = useRef(false);
  const preflight = persistence.preflight;
  if (!preflight) {
    return null;
  }
  return (
    <Dialog
      open={state.phase !== "idle"}
      onOpenChange={(open) => {
        if (open) {
          preflight.open();
        } else if (confirming) {
          returnFocus.current = useStorageState.getState().closing === "idle";
          setConfirming(false);
        } else {
          void preflight.cancel();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="tool"
          size="xs"
          shape="pill"
          aria-disabled={!enabled}
          aria-label="恢复预检"
          title={enabled ? "恢复预检" : "完成保存、导入和备份后可预检"}
        >
          <span>
            <span className="max-sm:hidden">恢复</span>预检
          </span>
        </Button>
      </DialogTrigger>
      <BackupDialogContent>
        {confirming ? (
          <MaintenanceConfirmation />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>恢复预检</DialogTitle>
              <DialogDescription>
                在独立目录重建并试读备份。本次只检查，不会替换当前资料库。
              </DialogDescription>
            </DialogHeader>
            <PreflightStatus state={state} />
            <DialogFooter>
              <DialogClose asChild>
                <Button
                  ref={dismiss}
                  type="button"
                  variant="secondary"
                  aria-disabled={state.phase === "cancelling"}
                >
                  {dismissLabel(state)}
                </Button>
              </DialogClose>
              {state.phase === "prompt" && (
                <Button
                  type="button"
                  onClick={() => {
                    // 原生选择器返回后，焦点留在整个预检期间都存在的操作上。
                    dismiss.current?.focus();
                    void preflight.run();
                  }}
                >
                  选择备份文件
                </Button>
              )}
              {(state.phase === "prompt" || state.phase === "complete") && (
                <Button
                  type="button"
                  variant="secondary"
                  ref={(node) => {
                    if (node && returnFocus.current) {
                      returnFocus.current = false;
                      node.focus();
                    }
                  }}
                  onClick={() => setConfirming(true)}
                >
                  进入恢复维护
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </BackupDialogContent>
    </Dialog>
  );
}
