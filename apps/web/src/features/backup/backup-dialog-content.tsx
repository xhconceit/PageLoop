import { DialogContent } from "@pageloop/ui/components/dialog";
import type { ReactNode } from "react";

export function BackupDialogContent({ children }: { children: ReactNode }) {
  return (
    <DialogContent
      size="sm"
      onCloseAutoFocus={(event) => {
        // 窗口恢复编辑后，弹窗延迟的回焦不能抢走作答框或其他控件的新焦点。
        if (document.activeElement && document.activeElement !== document.body) {
          event.preventDefault();
        }
      }}
    >
      {children}
    </DialogContent>
  );
}
