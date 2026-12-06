import type { ComponentProps } from "react";
import { cn } from "cn";
import { fieldStyles } from "./field-styles";

function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      {...props}
      data-slot="textarea"
      className={cn(
        fieldStyles,
        "block min-h-[76px] resize-y rounded-md px-[11px] py-[9px] leading-question",
        className,
      )}
    />
  );
}

export { Textarea };
