import { Button } from "@pageloop/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@pageloop/ui/components/dialog";
import { type ReactElement, useEffect, useState } from "react";
import { useOutletContext } from "react-router";
import type { AppShellContext } from "../../layouts/app-shell";

export function ImportDialog({ children }: { children: ReactElement }) {
  const { importDialogOpen, setImportDialogOpen } = useOutletContext<AppShellContext>();
  useEffect(() => () => setImportDialogOpen(false), [setImportDialogOpen]);

  return (
    <Dialog open={importDialogOpen} onOpenChange={setImportDialogOpen}>
      <DialogTrigger
        asChild
        aria-keyshortcuts="Control+O Meta+O"
        title="导入学习资料（Ctrl+O / ⌘O）"
      >
        {children}
      </DialogTrigger>
      <DialogContent aria-describedby={undefined} className="gap-0 overflow-hidden p-0 sm:p-0">
        <ImportBody open={importDialogOpen} onClose={() => setImportDialogOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

// DialogContent 首次打开才挂载子树。每次打开都能重新尝试加载，关闭后忽略迟到的结果。
function ImportBody({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [formModule, setFormModule] = useState<typeof import("./import-form") | null>();
  useEffect(() => {
    if (!open) {
      return;
    }
    let active = true;
    void import("./import-form")
      .catch(() => null)
      .then((module) => {
        if (active) {
          setFormModule(module);
        }
      });
    return () => {
      active = false;
    };
  }, [open]);

  if (formModule) {
    const { ImportForm } = formModule;
    return <ImportForm open={open} onClose={onClose} />;
  }
  return (
    <div className="grid gap-4 p-5">
      <DialogHeader>
        <DialogTitle>导入学习资料</DialogTitle>
      </DialogHeader>
      {formModule === null ? (
        <>
          <p role="alert">无法加载导入表单，请关闭后重试。</p>
          <DialogClose asChild>
            <Button type="button">关闭</Button>
          </DialogClose>
        </>
      ) : (
        <p role="status">正在加载导入表单…</p>
      )}
    </div>
  );
}
