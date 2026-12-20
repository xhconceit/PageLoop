import { Banner } from "@pageloop/ui/components/banner";
import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { Select } from "@pageloop/ui/components/select";
import { type ReactNode, useId, useLayoutEffect, useRef } from "react";
import { ImportFileInput } from "./import-file-input";
import type { FileChoice, ImportKind, ImportSource, SavedFile } from "./prepare-import";

const labels = { book: "教材文件", quiz: "配套题库" };

type ChoiceProps<K extends ImportKind> = {
  kind: K;
  file: FileChoice<ImportSource[K]> | null;
  saved: SavedFile<ImportSource[K]>[];
  onSelect: (file: FileChoice<ImportSource[K]> | null) => void;
};

type FilePickerProps<K extends ImportKind> = ChoiceProps<K> & {
  hint: ReactNode;
  error?: string | undefined;
  children?: ReactNode;
};

function ImportError({ id, message }: { id: string; message: string }) {
  const banner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (message) {
      banner.current?.scrollIntoView({ block: "nearest" });
    }
  }, [message]);

  return (
    <Banner
      id={id}
      variant="error"
      ref={banner}
      className="mt-2 scroll-mt-20 scroll-mb-2 items-start whitespace-pre-wrap"
    >
      {message}
    </Banner>
  );
}

type BatchProps = {
  dragging: boolean;
  onSelect: (files: File[]) => void;
  error: string | undefined;
};

// 表单晚于弹窗挂载时，焦点可能还在弹窗本身。只在此时接管初始焦点。
function focusBatchButton(button: HTMLButtonElement | null) {
  if (button && button.closest('[role="dialog"][data-state="open"]') === document.activeElement) {
    button.focus({ preventScroll: true });
  }
}

export function BatchPicker({ dragging, onSelect, error }: BatchProps) {
  const picker = useRef<HTMLInputElement>(null);
  const errorId = useId();
  return (
    <div className="xs:px-5.5 xs:pt-3.5 px-4 pt-3">
      <ImportFileInput kind="batch" ref={picker} label="同时选择教材和题库" onPick={onSelect} />
      <Button
        ref={focusBatchButton}
        type="button"
        variant="secondary"
        className="bg-practice-surface text-muted-foreground hover:bg-accent-soft data-[dragging=true]:border-brand-accent data-[dragging=true]:bg-accent-soft h-auto w-full border-dashed p-3 text-sm font-normal whitespace-normal"
        data-dragging={dragging}
        aria-describedby={error ? errorId : undefined}
        onClick={() => picker.current?.click()}
      >
        {dragging ? (
          "松开以选用文件"
        ) : (
          <span>
            点击选择或拖放教材<span className="max-sm:hidden">（PDF/DOCX/EPUB/TXT）</span>和 JSON
            题库
          </span>
        )}
      </Button>
      {error ? <ImportError id={errorId} message={error} /> : null}
    </div>
  );
}

function SavedFileSelect<K extends ImportKind>({
  kind,
  file,
  saved,
  onSelect,
  description,
  invalid,
}: ChoiceProps<K> & { description: string; invalid: boolean }) {
  const reuse = kind === "book" ? "选择已有教材" : "选择已有题库";
  const selected = file && "source" in file ? file : null;
  return (
    <div className="min-w-0 flex-1">
      <Select
        aria-label={reuse}
        aria-describedby={description}
        aria-invalid={invalid}
        className="h-auto min-h-8.75 py-1.5 **:data-[slot=select-value]:wrap-anywhere **:data-[slot=select-value]:whitespace-normal dark:h-auto"
        title={file?.name}
        value={selected?.id ?? ""}
        onChange={(event) => {
          const id = event.currentTarget.value;
          onSelect(saved.find((item) => String(item.id) === id) ?? null);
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

export function FilePicker<K extends ImportKind>({
  hint,
  error,
  children,
  ...choice
}: FilePickerProps<K>) {
  const { kind, file, saved, onSelect } = choice;
  const input = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const hintId = useId();
  const errorId = useId();
  const description = error ? `${errorId} ${hintId}` : hintId;
  const label = labels[kind];

  return (
    <div className="xs:flex-row xs:gap-3 flex flex-col gap-1.25">
      <span className="xs:w-17 xs:pt-1.5 shrink-0 text-sm font-medium">{label}</span>
      <div className="min-w-0 flex-1">
        <ImportFileInput ref={input} kind={kind} label={label} onPick={onSelect} />
        <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1.5">
          <div className={file ? "max-xs:basis-full min-w-0 flex-1" : "min-w-0 flex-1"}>
            {saved.length ? (
              <SavedFileSelect {...choice} description={description} invalid={Boolean(error)} />
            ) : (
              <div
                className="border-control-border bg-practice-surface flex min-h-8.5 items-center gap-1.5 rounded-sm border px-2.5 py-1 text-xs font-normal wrap-anywhere"
                title={file?.name}
              >
                <span className="min-w-0 flex-1">
                  {file?.name ?? <span className="text-muted-foreground">未选择文件</span>}
                </span>
                {file && kind === "quiz" ? (
                  <Button
                    type="button"
                    variant="link"
                    size="xs"
                    className="text-muted-foreground hover:text-foreground -mr-1 h-6 px-1 font-normal"
                    aria-label={`移除${label}`}
                    onClick={() => {
                      // 移除按钮会随文件消失，先把焦点交给同一行的选择按钮。
                      choose.current?.focus({ preventScroll: true });
                      onSelect(null);
                    }}
                  >
                    <Icon name="x" size="sm" />
                    <span className="xs:hidden">移除</span>
                  </Button>
                ) : null}
              </div>
            )}
          </div>
          {saved.length && file && kind === "quiz" ? (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="text-muted-foreground hover:text-foreground font-normal"
              aria-label={`移除${label}`}
              onClick={() => {
                // 移除按钮会随文件消失，先把焦点交给同一行的选择按钮。
                choose.current?.focus({ preventScroll: true });
                onSelect(null);
              }}
            >
              <Icon name="x" size="sm" />
              <span className="xs:hidden">移除</span>
            </Button>
          ) : null}
          <Button
            ref={choose}
            type="button"
            variant="secondary"
            aria-label={`${file ? "重新选择" : "选择"}${label}`}
            aria-describedby={description}
            onClick={() => input.current?.click()}
          >
            {file ? "重新选择" : "选择文件"}
          </Button>
        </div>
        {error ? <ImportError id={errorId} message={error} /> : null}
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
