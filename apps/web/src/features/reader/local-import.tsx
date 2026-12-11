import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { useRef } from "react";

const formats = {
  book: { name: "教材", extension: ".txt", mime: "text/plain", label: "导入教材 TXT" },
  quiz: { name: "题库", extension: ".json", mime: "application/json", label: "导入题库 JSON" },
};

export type ImportKind = keyof typeof formats;

export async function readImportFile(file: File, kind: ImportKind): Promise<string> {
  const { name, extension } = formats[kind];
  if (!file.name.toLowerCase().endsWith(extension)) {
    throw new Error(`请选择扩展名为 ${extension} 的${name}文件。`);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    throw new Error(`无法读取${name}，请确认文件为 UTF-8 编码的文本后重试。`);
  }
}

export function ImportButton({
  kind,
  disabled = false,
  onImport,
}: {
  kind: ImportKind;
  disabled?: boolean;
  onImport: (file: File, kind: ImportKind) => Promise<void>;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const { extension, mime, label } = formats[kind];
  return (
    <>
      <input
        ref={picker}
        type="file"
        accept={`${extension},${mime}`}
        aria-label={label}
        disabled={disabled}
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) {
            void onImport(file, kind);
          }
        }}
      />
      <Button
        type="button"
        variant="ink"
        disabled={disabled}
        onClick={() => picker.current?.click()}
      >
        <Icon name="upload" />
        {label}
      </Button>
    </>
  );
}
