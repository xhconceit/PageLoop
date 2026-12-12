import type { Ref } from "react";
import { formats, type ImportKind } from "./prepare-import";

type ImportFileInputProps = {
  ref: Ref<HTMLInputElement>;
  kind: ImportKind;
  label?: string;
  disabled?: boolean;
  onPick: (file: File) => void;
};

export function ImportFileInput({ ref, kind, label, disabled, onPick }: ImportFileInputProps) {
  const format = formats[kind];

  return (
    <input
      ref={ref}
      type="file"
      accept={`${format.extension},${format.mime}`}
      aria-label={label ?? format.label}
      disabled={disabled}
      hidden
      onChange={(event) => {
        const file = event.currentTarget.files?.[0];
        // 清空原生选择，允许修改文件后再次选择同一路径。
        event.currentTarget.value = "";
        if (file) {
          onPick(file);
        }
      }}
    />
  );
}
