import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { useRef } from "react";
import { ImportFileInput } from "../import/import-file-input";
import { formats, type ImportKind } from "../import/prepare-import";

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
  const { label } = formats[kind];
  return (
    <>
      <ImportFileInput
        ref={picker}
        kind={kind}
        disabled={disabled}
        onPick={(file) => void onImport(file, kind)}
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
