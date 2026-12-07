import type { ComponentProps } from "react";
import { singleLineFieldStyles } from "../lib/field-styles";
import { cn } from "../lib/utils";

function Select({ className, multiple, size, hidden, ...props }: ComponentProps<"select">) {
  const isList = multiple || (size ?? 0) > 1;

  return (
    <span className="flex min-w-0 items-center" hidden={hidden}>
      <select
        {...props}
        data-slot="select"
        multiple={multiple}
        size={size}
        hidden={hidden}
        className={cn(
          singleLineFieldStyles,
          isList ? "h-auto dark:h-auto py-1" : "peer appearance-none pe-8 enabled:cursor-pointer forced-colors:appearance-auto",
          className,
        )}
      />
      {!isList && (
        <svg
          aria-hidden="true"
          viewBox="0 0 8 5"
          className="pointer-events-none relative -ms-5 me-3 h-1.25 w-2 shrink-0 fill-current text-muted-foreground peer-disabled:text-field-disabled-foreground forced-colors:hidden"
        >
          <path d="M0 0h8L4 5z" />
        </svg>
      )}
    </span>
  );
}

export { Select };
