import type { ComponentProps } from "react";
import { cn } from "cn";
import { fieldStyles, singleLineFieldStyles } from "./field-styles";

function Select({ className, multiple, size, ...props }: ComponentProps<"select">) {
  const isList = multiple || (size ?? 0) > 1;
  const control = (
    <select
      data-slot="select"
      multiple={multiple}
      size={size}
      className={cn(
        fieldStyles,
        singleLineFieldStyles,
        isList ? "h-auto dark:h-auto" : "peer appearance-none pe-[30px] enabled:cursor-pointer",
        className,
      )}
      {...props}
    />
  );

  if (isList || props.hidden) return control;

  return (
    <span className="flex min-w-0 items-center">
      {control}
      <svg
        aria-hidden="true"
        className="pointer-events-none relative -ms-[19px] me-[11px] h-[5px] w-2 shrink-0 fill-current text-muted-foreground peer-disabled:opacity-45"
        viewBox="0 0 8 5"
      >
        <path d="M0 0h8L4 5z" />
      </svg>
    </span>
  );
}

export { Select };
