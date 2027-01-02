import { bookExtensions } from "@pageloop/reader";
import type { Ref } from "react";

const fileAccept = {
  book: [
    ...bookExtensions,
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/epub+zip",
    "text/plain",
  ].join(","),
  quiz: ".json,application/json",
};

type ImportFileInputProps = {
  ref: Ref<HTMLInputElement>;
  label: string;
  disabled?: boolean;
} & (
  | { kind: keyof typeof fileAccept; onPick: (file: File) => void }
  | { kind: "batch"; onPick: (files: File[]) => void }
);

export function ImportFileInput({ ref, kind, label, disabled, onPick }: ImportFileInputProps) {
  return (
    <input
      ref={ref}
      type="file"
      accept={kind === "batch" ? `${fileAccept.book},${fileAccept.quiz}` : fileAccept[kind]}
      multiple={kind === "batch"}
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
        if (kind === "batch") {
          onPick(files);
        } else {
          onPick(files[0]);
        }
      }}
    />
  );
}
