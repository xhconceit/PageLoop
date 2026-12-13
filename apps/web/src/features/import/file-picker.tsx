import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { Select } from "@pageloop/ui/components/select";
import { type ReactNode, useId, useRef } from "react";
import { ImportFileInput } from "./import-file-input";
import type { FileChoice, ImportKind, SavedFile } from "./prepare-import";

const labels = { book: "教材文件", quiz: "配套题库" };

type ChoiceProps<T> = {
  kind: ImportKind;
  file: FileChoice<T> | null;
  saved: SavedFile<T>[];
  onSelect: (file: FileChoice<T> | null) => void;
};

type FilePickerProps<T> = ChoiceProps<T> & {
  hint: ReactNode;
  error?: ReactNode;
  children?: ReactNode;
};

function SavedFileSelect<T>({
  kind,
  file,
  saved,
  onSelect,
  hintId,
}: ChoiceProps<T> & { hintId: string }) {
  const reuse = kind === "book" ? "选择已有教材" : "选择已有题库";
  const selected = file && "source" in file ? file : null;
  return (
    <div className="min-w-0 flex-1">
      <Select
        aria-label={reuse}
        aria-describedby={hintId}
        className="h-auto min-h-8.75 py-1.5 dark:h-auto [&>span]:wrap-anywhere [&>span]:whitespace-normal"
        title={file?.name}
        value={selected?.id ?? ""}
        onChange={(event) => {
          const id = Number(event.currentTarget.value);
          onSelect(saved.find((item) => item.id === id) ?? null);
        }}
      >
        <option value="">{selected ? `移除${labels[kind]}` : (file?.name ?? reuse)}</option>
        {saved.map(({ id, materialName, name }) => (
          <option key={id} value={id}>
            {materialName} · {name}
          </option>
        ))}
      </Select>
    </div>
  );
}

export function FilePicker<T>({ hint, error, children, ...choice }: FilePickerProps<T>) {
  const { kind, file, saved, onSelect } = choice;
  const input = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const label = labels[kind];

  return (
    <div className="flex flex-col gap-1.25 min-[441px]:flex-row min-[441px]:gap-3">
      <span className="shrink-0 text-sm font-medium min-[441px]:w-17 min-[441px]:pt-1.5">
        {label}
      </span>
      <div className="min-w-0 flex-1">
        <ImportFileInput ref={input} kind={kind} label={label} onPick={onSelect} />
        <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1.5">
          <div className={file ? "min-w-0 flex-1 max-[441px]:basis-full" : "min-w-0 flex-1"}>
            {saved.length ? (
              <SavedFileSelect {...choice} hintId={hintId} />
            ) : (
              <div
                className="border-control-border bg-practice-surface flex min-h-8.5 items-center rounded-sm border px-2.5 py-1.5 text-xs font-normal wrap-anywhere"
                title={file?.name}
              >
                {file?.name ?? <span className="text-muted-foreground">未选择文件</span>}
              </div>
            )}
          </div>
          {file && kind === "quiz" ? (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="text-muted-foreground font-normal"
              aria-label={`移除${label}`}
              onClick={() => onSelect(null)}
            >
              <Icon name="x" size="sm" />
              <span className="min-[441px]:hidden">移除</span>
            </Button>
          ) : null}
          <Button
            type="button"
            variant="secondary"
            aria-label={`${file ? "重新选择" : "选择"}${label}`}
            aria-describedby={hintId}
            onClick={() => input.current?.click()}
          >
            {file ? "重新选择" : "选择文件"}
          </Button>
        </div>
        {error}
        <div className="text-muted-foreground text-xxs mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-1 font-normal">
          <span id={hintId} aria-live="polite">
            {hint}
          </span>
          {children ? <div className="min-w-0">{children}</div> : null}
        </div>
      </div>
    </div>
  );
}
