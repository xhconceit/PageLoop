import { Dialog, DialogContent, DialogTrigger } from "@pageloop/ui/components/dialog";
import { type ReactElement, useEffect } from "react";
import { useOutletContext } from "react-router";
import type { AppShellContext } from "../../layouts/app-shell";
import { ImportForm } from "./import-form";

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
        <ImportForm open={importDialogOpen} onClose={() => setImportDialogOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
