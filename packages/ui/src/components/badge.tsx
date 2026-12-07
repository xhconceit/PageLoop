import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/utils";

const badgeStyles = {
  neutral: "bg-muted-foreground/10 text-muted-foreground",
  accent: "bg-accent-soft text-brand-accent",
  success: "bg-success/10 text-success",
  error: "bg-error/10 text-error",
};

type BadgeProps = ComponentProps<"span"> & {
  children: ReactNode;
  variant?: keyof typeof badgeStyles;
};

function Badge({ children, variant = "neutral", className, ...props }: BadgeProps) {
  return (
    <span
      {...props}
      data-slot="badge"
      data-variant={variant}
      className={cn(
        "inline-flex w-fit items-center gap-1 whitespace-nowrap rounded-pill px-2.25 py-0.75",
        "font-sans text-xxs tabular-nums",
        badgeStyles[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}

export { Badge };
