import type { ComponentProps } from "react";
import { cn } from "../lib/utils";

type RadioProps = Omit<ComponentProps<"input">, "type" | "children">;

function Radio({ className, ...props }: RadioProps) {
  return (
    <input
      {...props}
      type="radio"
      data-slot="radio"
      className={cn(
        "inline-block size-4 shrink-0 cursor-pointer appearance-none rounded-circle border p-0.75 align-middle",
        // 内边距隔开外圈和圆点，选中时只填充内容区。
        "border-muted-foreground/75 bg-clip-content text-brand-accent checked:border-current checked:bg-current",
        "enabled:hover:border-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent",
        "field-invalid:border-error field-invalid:text-error field-invalid:focus-visible:outline-error",
        "disabled:cursor-not-allowed disabled:border-field-disabled-foreground disabled:text-field-disabled-foreground",
        "forced-colors:appearance-auto",
        className,
      )}
    />
  );
}

export { Radio };
