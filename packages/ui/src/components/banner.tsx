import type { ComponentProps, ReactNode } from "react";
import { feedbackStyles } from "../lib/feedback-styles";
import { cn } from "../lib/utils";
import { Icon } from "./icon";

type BannerProps = ComponentProps<"div"> & {
  variant: keyof typeof feedbackStyles;
  children: ReactNode;
};

function Banner({ variant, children, className, role, ...props }: BannerProps) {
  const isError = variant === "error";

  return (
    <div
      {...props}
      data-slot="banner"
      data-variant={variant}
      role={role ?? (isError ? "alert" : "status")}
      className={cn(
        "flex min-w-0 items-center gap-2 rounded-md px-3 py-2 font-sans text-xs",
        feedbackStyles[variant],
        className,
      )}
    >
      <Icon name={isError ? "x" : "check"} />
      <div className="min-w-0 wrap-anywhere">{children}</div>
    </div>
  );
}

export { Banner };
