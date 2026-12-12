import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { type ReactNode, useId, useRef } from "react";
import { ImportFileInput } from "./import-file-input";
import type { ImportKind } from "./prepare-import";

type FilePickerProps = {
  kind: ImportKind;
  file: File | null;
  onSelect: (file: File) => void;
  onClear?: () => void;
  children: ReactNode;
};

export function FilePicker({ kind, file, onSelect, onClear, children }: FilePickerProps) {
  const input = useRef<HTMLInputElement>(null);
  const hint = useId();
  const label = kind === "book" ? "教材文件" : "配套题库";

  return (
    <div className="flex flex-col gap-1.5 sm:flex-row sm:gap-3">
      <span className="shrink-0 text-sm font-medium sm:w-17 sm:pt-1.5">{label}</span>
      <div className="min-w-0 flex-1">
        <ImportFileInput ref={input} kind={kind} label={label} onPick={onSelect} />
        <div className="flex items-center gap-2">
          <div className="border-control-border bg-practice-surface flex h-8.5 min-w-0 flex-1 items-center rounded-sm border px-2.5 text-xs font-normal">
            {file ? (
              <span className="truncate" title={file.name}>
                {file.name}
              </span>
            ) : (
              <span className="text-muted-foreground truncate">未选择文件</span>
            )}
            {file && onClear ? (
              <Button
                type="button"
                variant="tool"
                shape="circle"
                size="xs"
                className="ml-auto border-transparent bg-transparent"
                aria-label={`移除${label}`}
                onClick={onClear}
              >
                <Icon name="x" size="sm" />
              </Button>
            ) : null}
          </div>
          <Button
            type="button"
            variant="secondary"
            aria-label={`选择${label}`}
            aria-describedby={hint}
            onClick={() => input.current?.click()}
          >
            {file ? "重新选择" : "选择文件"}
          </Button>
        </div>
        <div id={hint} className="text-muted-foreground text-xxs mt-1 font-normal">
          {children}
        </div>
      </div>
    </div>
  );
}
