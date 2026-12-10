import type { ComponentProps, ReactNode } from "react";
import { feedbackStyles } from "../lib/feedback-styles";
import { cn } from "../lib/utils";

const badgeStyles = {
  neutral: "bg-muted-foreground/10 text-muted-foreground",
  accent: "bg-accent-soft text-brand-accent",
  ...feedbackStyles,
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
        "rounded-pill inline-flex w-fit items-center gap-1 px-2.25 py-0.75 whitespace-nowrap",
        "text-xxs font-sans tabular-nums",
        badgeStyles[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}

export { Badge };
