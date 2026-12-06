import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import { Slot } from "radix-ui";

const standardSize =
  "h-8.5 rounded-button px-3.5 dark:h-[31px] dark:text-[12px]";
const outlinedControl =
  "border-control-border bg-control button-enabled:hover:border-muted-foreground";
const compactLabel = "px-2.5 text-[12px] font-medium text-muted-foreground";

const buttonVariants = cva(
  [
    "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap",
    "border font-sans text-(length:--text-button) font-semibold",
    "transition-colors duration-(--duration-fast) ease-standard motion-reduce:transition-none",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent",
    "button-enabled:active:inset-ring button-enabled:active:inset-ring-current/40",
    "button-disabled:cursor-not-allowed button-disabled:opacity-45",
  ],
  {
    variants: {
      variant: {
        default: [
          standardSize,
          "border-transparent bg-primary text-primary-foreground button-enabled:hover:bg-primary-hover dark:px-3",
        ],
        ink: [
          standardSize,
          "border-ink-border bg-ink text-ink-foreground button-enabled:hover:bg-ink-hover dark:px-[11px]",
        ],
        secondary: [standardSize, outlinedControl, "text-foreground dark:px-3"],
        danger: [
          standardSize,
          "border-danger-border bg-danger-soft text-danger-foreground button-enabled:hover:border-error dark:px-3",
        ],
        icon: [outlinedControl, "size-8 rounded-circle px-0 text-muted-foreground"],
        tool: [
          outlinedControl,
          compactLabel,
          "h-7.5 rounded-sm",
          "aria-pressed:border-transparent aria-pressed:bg-accent-soft aria-pressed:font-semibold aria-pressed:text-brand-accent",
          "dark:aria-pressed:border-brand-accent aria-pressed:button-enabled:hover:border-brand-accent",
          "dark:aria-pressed:button-enabled:hover:bg-control",
        ],
        link: [
          "h-7.5 rounded-button border-transparent bg-transparent px-1.5",
          "text-brand-accent underline-offset-2 button-enabled:hover:underline",
        ],
        "theme-pill": [outlinedControl, compactLabel, "h-7 gap-1.25 rounded-pill"],
      },
      size: {
        default: "py-0 leading-[normal]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean };

function stopActivation(event: React.SyntheticEvent) {
  event.preventDefault();
  event.stopPropagation();
}

function stopActivationKey(event: React.KeyboardEvent) {
  if (event.key === "Enter" || event.key === " ") stopActivation(event);
}

const disabledEvents = {
  onClickCapture: stopActivation,
  onAuxClickCapture: stopActivation,
  onKeyDownCapture: stopActivationKey,
  onKeyUpCapture: stopActivationKey,
};

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  children,
  disabled,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  const child = asChild && React.isValidElement<React.HTMLProps<HTMLElement>>(children) ? children : null;
  const ariaDisabled = child?.props["aria-disabled"] ?? props["aria-disabled"];
  const guard = (asChild && disabled) || ariaDisabled === true || ariaDisabled === "true"
    ? disabledEvents
    : undefined;
  let content = children;

  // Slot 会先执行子元素的事件处理器，因此两层都需要拦截激活事件。
  if (child && guard) {
    const isLink = child.type === "a" && child.props.href != null;
    content = React.cloneElement(child, {
      ...guard,
      "aria-disabled": true,
      ...(disabled && child.type === "button" && { disabled: true }),
      ...(isLink && { href: undefined, role: child.props.role ?? props.role ?? "link" }),
      tabIndex: disabled ? -1 : child.props.tabIndex ?? props.tabIndex ?? (isLink ? 0 : undefined),
    });
  }

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={child?.type === "a" ? undefined : disabled}
      {...props}
      {...guard}
    >
      {content}
    </Comp>
  );
}

export { Button, buttonVariants };
