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
  const options = saved.map(({ id, materialName, name }) => ({
    id,
    text: `${materialName} · ${name}`,
  }));
  const showIds = new Set(options.map((item) => item.text)).size < options.length;
  return (
    <div className="min-w-0 flex-1">
      <Select
        aria-label={reuse}
        aria-describedby={hintId}
        title={file?.name}
        value={selected?.id ?? ""}
        onChange={(event) => {
          const id = Number(event.currentTarget.value);
          onSelect(saved.find((item) => item.id === id) ?? null);
        }}
      >
        <option value="">{selected ? `移除${labels[kind]}` : (file?.name ?? reuse)}</option>
        {options.map((item) => (
          <option key={item.id} value={item.id}>
            {showIds ? `#${item.id} · ${item.text}` : item.text}
          </option>
        ))}
      </Select>
    </div>
  );
}

export function FilePicker<T>({ hint, children, ...choice }: FilePickerProps<T>) {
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
        <div className="flex items-center gap-2">
          <div
            className={
              saved.length
                ? "flex min-w-0 flex-1 items-center gap-1"
                : "border-control-border bg-practice-surface flex h-8.5 min-w-0 flex-1 items-center rounded-sm border pr-1 pl-2.5 text-xs font-normal"
            }
          >
            {saved.length ? (
              <SavedFileSelect {...choice} hintId={hintId} />
            ) : (
              <div className="min-w-0 flex-1 truncate pr-1.5" title={file?.name}>
                {file?.name ?? <span className="text-muted-foreground">未选择文件</span>}
              </div>
            )}
            {file && kind === "quiz" ? (
              <Button
                type="button"
                variant="tool"
                shape="circle"
                size="xs"
                className="border-transparent bg-transparent"
                aria-label={`移除${label}`}
                onClick={() => onSelect(null)}
              >
                <Icon name="x" size="sm" />
              </Button>
            ) : null}
          </div>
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
