import type { ComponentProps, MouseEvent } from "react";
import { isFieldDisabled } from "../lib/disabled";
import type { TextValueProps } from "../lib/field-props";
import {
  fieldSurfaceStyles,
  singleLineFieldSizeStyles,
  singleLineFieldStyles,
  textEntryStateStyles,
} from "../lib/field-styles";
import { cn } from "../lib/utils";
import { Icon } from "./icon";

const searchContainerStyles = [
  ...fieldSurfaceStyles,
  singleLineFieldSizeStyles,
  "flex cursor-text items-center gap-1.5 ps-2.5 pe-3",
  "focus-within:border-brand-accent focus-within:ring-3 focus-within:ring-brand-accent/14",
  "has-[>input:enabled:is([aria-invalid=true],:user-invalid)]:border-error",
  "has-[>input:enabled:is([aria-invalid=true],:user-invalid)]:text-error",
  "has-[>input:enabled:is([aria-invalid=true],:user-invalid)]:focus-within:ring-error/14",
  "has-[>input[readonly]]:bg-practice-surface",
  "has-[>input:disabled]:cursor-not-allowed has-[>input:disabled]:border-transparent has-[>input:disabled]:bg-field-disabled has-[>input:disabled]:text-field-disabled-foreground",
];

function focusSearchInput(event: MouseEvent<HTMLSpanElement>) {
  if (event.target instanceof Element && event.target.closest("input")) {
    return;
  }
  const field = event.currentTarget.querySelector("input");
  if (!field || field.disabled) {
    return;
  }
  event.preventDefault();
  field.focus();
}

type InputProps = Omit<
  ComponentProps<"input">,
  "children" | "dangerouslySetInnerHTML" | "checked" | "defaultChecked" | "value" | "defaultValue"
> &
  TextValueProps<HTMLInputElement, string | number>;

function Input({ type = "text", className, style, ...props }: InputProps) {
  const isSearch = type === "search";
  const disabled = isFieldDisabled(props);
  if (!isSearch) {
    return (
      <input
        {...props}
        type={type}
        disabled={disabled}
        style={style}
        data-slot="input"
        className={cn(singleLineFieldStyles, textEntryStateStyles, className)}
      />
    );
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: 外层容器仅用于点击图标或留白时将焦点转发至内部 input
    <span
      data-slot="input"
      hidden={props.hidden}
      style={style}
      onMouseDown={focusSearchInput}
      className={cn(searchContainerStyles, className)}
    >
      <input
        {...props}
        type={type}
        disabled={disabled}
        className="peer placeholder:text-muted-foreground disabled:placeholder:text-field-disabled-foreground h-full w-full min-w-0 bg-transparent text-inherit outline-hidden disabled:cursor-not-allowed"
      />
      {!props.hidden && (
        <Icon
          name="search"
          size="sm"
          className="text-muted-foreground peer-disabled:text-field-disabled-foreground pointer-events-none order-first"
        />
      )}
    </span>
  );
}

export { Input };
