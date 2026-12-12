import { Progress as ProgressPrimitive } from "radix-ui";
import type { ComponentProps, CSSProperties } from "react";
import { cn } from "../lib/utils";

type ProgressProps = Omit<
  ComponentProps<"div">,
  "children" | "role" | "aria-valuemin" | "aria-valuemax" | "aria-valuenow"
> & {
  value: number;
  max?: number;
  size?: "sm" | "md";
  showPercentage?: boolean;
} & ({ "aria-label": string } | { "aria-labelledby": string });

function Progress({
  value,
  max = 100,
  size = "md",
  showPercentage = true,
  className,
  ...props
}: ProgressProps) {
  const total = Number.isFinite(max) && max > 0 ? max : 100;
  const completed = Number.isFinite(value) ? Math.min(total, Math.max(0, value)) : 0;
  const percent = (completed / total) * 100;

  return (
    <ProgressPrimitive.Root
      {...props}
      value={completed}
      max={total}
      data-slot="progress"
      data-size={size}
      className={cn(
        "inline-flex w-fit max-w-full min-w-0 items-center align-middle",
        size === "sm" ? "gap-2.5" : "gap-2",
        className,
      )}
    >
      <div
        data-slot="progress-track"
        className={cn(
          "rounded-pill bg-control-border min-w-0 flex-auto overflow-hidden forced-colors:bg-[GrayText] forced-colors:forced-color-adjust-none",
          size === "sm" ? "h-0.75 w-9.5" : "h-1.5 w-27.5",
        )}
      >
        <ProgressPrimitive.Indicator
          data-slot="progress-indicator"
          className={cn(
            "rounded-pill bg-brand-accent h-full w-(--progress-width) forced-colors:bg-[Highlight]",
            "duration-normal ease-layout transition-[width] motion-reduce:transition-none motion-safe:starting:w-0",
          )}
          style={{ "--progress-width": `${percent}%` } as CSSProperties}
        />
      </div>
      {showPercentage ? (
        <span
          aria-hidden="true"
          className={cn(
            "text-muted-foreground shrink-0 font-sans font-normal tabular-nums",
            size === "sm" ? "text-xs" : "text-xxs",
          )}
        >
          {Math.round(percent)}%
        </span>
      ) : null}
    </ProgressPrimitive.Root>
  );
}

export { Progress };
