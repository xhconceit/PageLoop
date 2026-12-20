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
import { useLayoutEffect, useRef } from "react";
import { persistence } from "../../persistence/persistence";
import { BackupDialogContent } from "./backup-dialog-content";

export function MaintenanceEntry() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="secondary">
          进入恢复维护
        </Button>
      </DialogTrigger>
      <BackupDialogContent>
        <MaintenanceConfirmation />
      </BackupDialogContent>
    </Dialog>
  );
}

export function MaintenanceConfirmation() {
  const cancel = useRef<HTMLButtonElement>(null);
  // 复用同一个预检弹窗时，原先的入口已卸载。下一次按键默认取消。
  useLayoutEffect(() => {
    cancel.current?.focus();
  }, []);
  return (
    <>
      <DialogHeader>
        <DialogTitle>重启并进入恢复维护？</DialogTitle>
        <DialogDescription>
          请先保存并退出其他 PageLoop 窗口。本窗口会等待学习记录保存完毕，再退出并打开维护窗口。
        </DialogDescription>
      </DialogHeader>
      <p>进入后可选择 ZIP 备份或保留的旧库。只有重新预检并确认后，才会切换整份资料库。</p>
      <DialogFooter>
        <DialogClose asChild>
          <Button ref={cancel} type="button" variant="secondary">
            取消
          </Button>
        </DialogClose>
        <DialogClose asChild>
          <Button type="button" onClick={() => void persistence.enterMaintenance()}>
            重启并进入维护
          </Button>
        </DialogClose>
      </DialogFooter>
    </>
  );
}
