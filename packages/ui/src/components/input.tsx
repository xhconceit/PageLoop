import type { ComponentProps, MouseEvent } from "react";
import { Search } from "lucide-react";
import {
  fieldSurfaceStyles,
  singleLineFieldSizeStyles,
  singleLineFieldStyles,
  textEntryStateStyles,
} from "../lib/field-styles";
import { cn } from "../lib/utils";

const searchContainerStyles = [
  ...fieldSurfaceStyles,
  singleLineFieldSizeStyles,
  "flex cursor-text items-center gap-1.5 ps-2.5 pe-3",
  "focus-within:border-brand-accent focus-within:ring-3 focus-within:ring-brand-accent/14",
  "has-[>input:enabled:is([aria-invalid=true],:user-invalid)]:border-error",
  "has-[>input:enabled:is([aria-invalid=true],:user-invalid)]:text-error",
  "has-[>input:enabled:is([aria-invalid=true],:user-invalid)]:focus-within:ring-error/14",
  "has-[>input[readonly]]:border-dashed has-[>input[readonly]]:border-muted-foreground/50 has-[>input[readonly]]:bg-transparent",
  "has-[>input:disabled]:cursor-not-allowed has-[>input:disabled]:border-transparent has-[>input:disabled]:bg-field-disabled has-[>input:disabled]:text-field-disabled-foreground",
];

function focusSearchInput(event: MouseEvent<HTMLSpanElement>) {
  if (event.target instanceof Element && event.target.closest("input")) return;
  const field = event.currentTarget.querySelector("input");
  if (!field || field.disabled) return;
  event.preventDefault();
  field.focus();
}

function Input({ type = "text", className, style, ...props }: ComponentProps<"input">) {
  const isSearch = type === "search";
  if (!isSearch || props.hidden) {
    return (
      <input
        {...props}
        type={type}
        style={style}
        data-slot="input"
        className={cn(singleLineFieldStyles, textEntryStateStyles, className)}
      />
    );
  }

  return (
    <span
      data-slot="input"
      style={style}
      onMouseDown={focusSearchInput}
      className={cn(searchContainerStyles, className)}
    >
      <input
        {...props}
        type={type}
        className="peer h-full w-full min-w-0 bg-transparent text-inherit outline-hidden placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:placeholder:text-field-disabled-foreground"
      />
      <Search
        aria-hidden="true"
        className="pointer-events-none order-first size-3.5 shrink-0 text-muted-foreground peer-disabled:text-field-disabled-foreground"
      />
    </span>
  );
}

export { Input };
