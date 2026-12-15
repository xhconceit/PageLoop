import { type ComponentProps, useImperativeHandle, useRef } from "react";
import TextareaAutosize from "react-textarea-autosize";
import { isFieldDisabled } from "../lib/disabled";
import type { TextValueProps } from "../lib/field-props";
import { fieldStyles, textEntryStateStyles } from "../lib/field-styles";
import { cn } from "../lib/utils";

type FieldProps = Omit<
  ComponentProps<"textarea">,
  "children" | "dangerouslySetInnerHTML" | "value" | "defaultValue" | "style"
> &
  TextValueProps<HTMLTextAreaElement, string>;
type AutosizeProps = FieldProps & {
  minRows?: number | undefined;
  maxRows?: number | undefined;
  style?: ComponentProps<typeof TextareaAutosize>["style"];
};
type TextareaProps =
  | AutosizeProps
  | (FieldProps & {
      minRows?: never;
      maxRows?: never;
      style?: ComponentProps<"textarea">["style"];
    });

const baseStyles = cn(fieldStyles, textEntryStateStyles, "block py-2");

function rowCount(value?: number) {
  return value !== undefined && Number.isFinite(value) && value >= 1
    ? Math.floor(value)
    : undefined;
}

function AutosizeTextarea({
  minRows,
  maxRows,
  rows,
  style,
  className,
  ref,
  ...props
}: AutosizeProps) {
  // 自动高度组件会合并内部 ref，由 React 负责外部函数 ref 的清理。
  const field = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle<HTMLTextAreaElement | null, HTMLTextAreaElement | null>(
    ref,
    () => field.current,
    [],
  );
  const upper = rowCount(maxRows);
  const lower = rowCount(minRows) ?? Math.min(rowCount(rows) ?? 1, upper ?? Infinity);
  return (
    <TextareaAutosize
      {...props}
      ref={field}
      disabled={isFieldDisabled(props)}
      data-slot="textarea"
      minRows={lower}
      {...(upper === undefined ? undefined : { maxRows: Math.max(lower, upper) })}
      {...(style === undefined ? undefined : { style })}
      // 自动高度按整行测量，使用主题的 20px 行高，避免恰好达到上限时提前滚动。
      className={cn(baseStyles, "resize-none overflow-y-auto leading-5", className)}
    />
  );
}

function Textarea(props: TextareaProps) {
  if (props.minRows !== undefined || props.maxRows !== undefined) {
    return <AutosizeTextarea {...props} />;
  }

  const { className, minRows, maxRows, ...fieldProps } = props;
  return (
    <textarea
      {...fieldProps}
      disabled={isFieldDisabled(props)}
      data-slot="textarea"
      className={cn(baseStyles, "min-h-19 resize-y leading-relaxed", className)}
    />
  );
}

export { Textarea };
