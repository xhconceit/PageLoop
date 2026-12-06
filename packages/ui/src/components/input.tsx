import type { ComponentProps } from "react";
import { cn } from "cn";
import { Search } from "lucide-react";
import { fieldStyles, singleLineFieldStyles } from "./field-styles";

function Input({ type = "text", className, ...props }: ComponentProps<"input">) {
  const isSearch = type === "search";
  const input = (
    <input
      {...props}
      type={type}
      data-slot="input"
      className={cn(fieldStyles, singleLineFieldStyles, isSearch && "peer ps-7.5", className)}
    />
  );

  if (!isSearch || props.hidden) return input;

  return (
    <span className="relative flex w-full min-w-0 items-center">
      {input}
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute start-2.5 size-3.5 text-muted-foreground peer-disabled:text-field-disabled-foreground"
      />
    </span>
  );
}

export { Input };
