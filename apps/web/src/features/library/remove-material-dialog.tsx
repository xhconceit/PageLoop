import { Button } from "@pageloop/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@pageloop/ui/components/dialog";
import { Icon } from "@pageloop/ui/components/icon";
import { useRef } from "react";
import { type LibraryMaterial, useReaderStore } from "../reader/reader-store";

type Props = {
  material: LibraryMaterial;
  label: string;
  disabled: boolean;
};

export function RemoveMaterialDialog({ material, label, disabled }: Props) {
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const removeMaterial = useReaderStore((state) => state.removeMaterial);
  const { id, quiz } = material;

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          ref={trigger}
          type="button"
          variant="link"
          size="sm"
          className="text-muted-foreground hover:text-error -mr-1.5 font-normal"
          disabled={disabled}
        >
          <Icon name="trash" size="sm" />
          移除教材
        </Button>
      </DialogTrigger>
      <DialogContent
        size="sm"
        className="gap-4 [@media(height<=24rem)]:gap-2 [@media(height<=24rem)]:py-3"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          cancel.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          // 取消时由弹窗回焦原按钮。确认后原资料卡已卸载。
          if (!trigger.current) {
            event.preventDefault();
            const next =
              document.getElementById("library-open") ??
              document.getElementById("catalog-search") ??
              document.getElementById("library-import");
            next?.focus();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>确认移除教材？</DialogTitle>
        </DialogHeader>
        <DialogDescription
          tabIndex={0}
          className="focus-visible:outline-brand-accent min-h-0 overflow-y-auto overscroll-contain rounded-xs focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          将清除这本教材的阅读进度、标注和笔记{quiz ? "，以及配套题库、作答记录和草稿" : ""}
          。此操作无法撤销，原始文件会保留。
          <span className="bg-practice-surface mt-3 block space-y-1 rounded-md p-3">
            <strong className="text-foreground block text-sm font-semibold">{label}</strong>
            {quiz ? <span className="block">配套题库 · {quiz.fileName}</span> : null}
          </span>
        </DialogDescription>
        <DialogFooter>
          <DialogClose asChild>
            <Button ref={cancel} type="button" variant="secondary">
              取消
            </Button>
          </DialogClose>
          <Button type="button" variant="danger" onClick={() => removeMaterial(id)}>
            确认移除
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
