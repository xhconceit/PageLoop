import type { ComponentProps } from "react";
import { Search } from "lucide-react";
import { singleLineFieldStyles } from "../lib/field-styles";
import { cn } from "../lib/utils";

const inputStyles = [
  ...singleLineFieldStyles,
  "[&[readonly]]:bg-field-disabled placeholder:text-muted-foreground disabled:placeholder:text-field-disabled-foreground",
];

function Input({ type = "text", className, ...props }: ComponentProps<"input">) {
  const isSearch = type === "search";
  const input = (
    <input
      {...props}
      type={type}
      data-slot="input"
      className={cn(inputStyles, isSearch && "peer ps-7.5", className)}
    />
  );

  if (!isSearch || props.hidden) return input;

  return (
    <span className="relative flex min-w-0 items-center">
      {input}
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute start-2.5 size-3.5 text-muted-foreground peer-disabled:text-field-disabled-foreground"
      />
    </span>
  );
}

export { Input };
