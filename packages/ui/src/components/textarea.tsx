import { type ComponentProps, useImperativeHandle, useRef } from "react";
import TextareaAutosize from "react-textarea-autosize";
import { fieldStyles, textEntryStateStyles } from "../lib/field-styles";
import { cn } from "../lib/utils";

type NativeTextareaProps = ComponentProps<"textarea">;
type TextareaProps =
  | (NativeTextareaProps & { minRows?: undefined; maxRows?: undefined })
  | (Omit<NativeTextareaProps, "style"> & {
      minRows?: number;
      maxRows?: number;
      style?: ComponentProps<typeof TextareaAutosize>["style"];
    });

function rowCount(value?: number) {
  return value !== undefined && Number.isFinite(value) && value >= 1
    ? Math.floor(value)
    : undefined;
}

function Textarea(props: TextareaProps) {
  const baseStyles = cn(fieldStyles, textEntryStateStyles, "block py-2");
  const field = useRef<HTMLTextAreaElement>(null);
  const autoSize = props.minRows !== undefined || props.maxRows !== undefined;
  useImperativeHandle(props.ref, () => field.current!, []);

  if (autoSize) {
    const { minRows, maxRows, rows, className, ...fieldProps } = props;
    const upper = rowCount(maxRows);
    const lower = rowCount(minRows) ?? Math.min(rowCount(rows) ?? 1, upper ?? Infinity);

    return (
      <TextareaAutosize
        {...fieldProps}
        ref={field}
        data-slot="textarea"
        minRows={lower}
        maxRows={upper === undefined ? undefined : Math.max(lower, upper)}
        // 自动高度按整行测量，使用主题的 20px 行高，避免恰好达到上限时提前滚动。
        className={cn(baseStyles, "resize-none overflow-y-auto leading-5", className)}
      />
    );
  }

  const { className, minRows, maxRows, ...fieldProps } = props;
  return (
    <textarea
      {...fieldProps}
      ref={field}
      data-slot="textarea"
      className={cn(baseStyles, "min-h-19 resize-y leading-relaxed", className)}
    />
  );
}

export { Textarea };
