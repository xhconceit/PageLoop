import { type ComponentProps, useCallback } from "react";
import TextareaAutosize from "react-textarea-autosize";
import { fieldStyles, textEntryStateStyles } from "../lib/field-styles";
import { cn } from "../lib/utils";

type NativeTextareaProps = ComponentProps<"textarea">;
type TextareaProps =
  | (NativeTextareaProps & { minRows?: undefined; maxRows?: undefined })
  | (Omit<NativeTextareaProps, "style"> & {
      minRows?: number | undefined;
      maxRows?: number | undefined;
      style?: ComponentProps<typeof TextareaAutosize>["style"];
    });

function rowCount(value?: number) {
  return value !== undefined && Number.isFinite(value) && value >= 1
    ? Math.floor(value)
    : undefined;
}

function Textarea(props: TextareaProps) {
  const baseStyles = cn(fieldStyles, textEntryStateStyles, "block py-2");
  const { ref } = props;
  const assignRef = useCallback(
    (node: HTMLTextAreaElement | null) => {
      if (typeof ref === "function") {
        ref(node);
        return;
      }
      if (ref) {
        ref.current = node;
      }
    },
    [ref],
  );
  const autoSize = props.minRows !== undefined || props.maxRows !== undefined;

  if (autoSize) {
    const { minRows, maxRows, rows, style, className, ref: _ref, ...fieldProps } = props;
    const upper = rowCount(maxRows);
    const lower = rowCount(minRows) ?? Math.min(rowCount(rows) ?? 1, upper ?? Infinity);

    return (
      <TextareaAutosize
        {...fieldProps}
        ref={assignRef}
        data-slot="textarea"
        minRows={lower}
        {...(upper === undefined ? undefined : { maxRows: Math.max(lower, upper) })}
        {...(style === undefined ? undefined : { style })}
        // 自动高度按整行测量，使用主题的 20px 行高，避免恰好达到上限时提前滚动。
        className={cn(baseStyles, "resize-none overflow-y-auto leading-5", className)}
      />
    );
  }

  const { className, minRows, maxRows, ref: _ref, ...fieldProps } = props;
  return (
    <textarea
      {...fieldProps}
      ref={assignRef}
      data-slot="textarea"
      className={cn(baseStyles, "min-h-19 resize-y leading-relaxed", className)}
    />
  );
}

export { Textarea };
