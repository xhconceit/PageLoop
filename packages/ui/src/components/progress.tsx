import { Progress as ProgressPrimitive } from "radix-ui";
import type { ComponentProps, CSSProperties } from "react";
import { cn } from "../lib/utils";

type ProgressProps = Omit<
  ComponentProps<"div">,
  "children" | "role" | "aria-valuemin" | "aria-valuemax" | "aria-valuenow"
> & {
  value: number;
  max?: number;
  showPercentage?: boolean;
} & ({ "aria-label": string } | { "aria-labelledby": string });

function Progress({ value, max = 100, showPercentage = true, className, ...props }: ProgressProps) {
  const total = Number.isFinite(max) && max > 0 ? max : 100;
  const completed = Number.isFinite(value) ? Math.min(total, Math.max(0, value)) : 0;
  const percent = (completed / total) * 100;

  return (
    <ProgressPrimitive.Root
      {...props}
      value={completed}
      max={total}
      data-slot="progress"
      className={cn("inline-flex w-fit max-w-full items-center gap-2 align-middle", className)}
    >
      <div className="h-1.5 w-27.5 min-w-0 flex-auto overflow-hidden rounded-pill bg-control-border forced-colors:forced-color-adjust-none forced-colors:bg-[GrayText]">
        <ProgressPrimitive.Indicator
          data-slot="progress-indicator"
          className={cn(
            "h-full w-(--progress-width) rounded-pill bg-brand-accent forced-colors:bg-[Highlight]",
            "transition-[width] duration-normal ease-layout motion-safe:starting:w-0 motion-reduce:transition-none",
          )}
          style={{ "--progress-width": `${percent}%` } as CSSProperties}
        />
      </div>
      {showPercentage && (
        <span
          aria-hidden="true"
          className="shrink-0 font-sans text-xxs font-normal tabular-nums text-muted-foreground"
        >
          {Math.round(percent)}%
        </span>
      )}
    </ProgressPrimitive.Root>
  );
}

export { Progress };
