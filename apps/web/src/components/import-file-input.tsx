import type { Ref } from "react";

type ImportFileInputProps = {
  ref: Ref<HTMLInputElement>;
  label: string;
  accept: string;
  disabled?: boolean;
} & (
  | { multiple?: false; onPick: (file: File) => void }
  | { multiple: true; onPick: (files: File[]) => void }
);

export function ImportFileInput({
  ref,
  label,
  accept,
  multiple,
  disabled,
  onPick,
}: ImportFileInputProps) {
  return (
    <input
      ref={ref}
      type="file"
      accept={accept}
      multiple={multiple}
      aria-label={label}
      disabled={disabled}
      hidden
      onChange={(event) => {
        // 先复制文件再清空原生选择，允许修改文件后再次选择同一路径。
        const files = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = "";
        if (!files[0]) {
          return;
        }
        if (multiple) {
          onPick(files);
        } else {
          onPick(files[0]);
        }
      }}
    />
  );
}
