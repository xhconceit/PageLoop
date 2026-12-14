import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import * as React from "react";
import { controlFocusStyles, withPointerFocus } from "../lib/pointer-focus";
import { cn } from "../lib/utils";

const buttonBase = [
  // 布局：使用行内弹性布局，内容水平、垂直居中；按钮不收缩，文字不换行。
  "inline-flex shrink-0 items-center justify-center whitespace-nowrap",
  // 基础外观：使用手形指针、1px 边框和半粗体无衬线字体。
  "cursor-pointer border font-sans font-semibold",
  // 动效：颜色变化使用快速过渡，用户开启减少动态效果时关闭过渡。
  "transition-colors duration-170 ease-standard motion-reduce:transition-none",
  controlFocusStyles,
  // 禁用态：显示禁止操作的指针，并将按钮的不透明度降至 45%。
  "disabled:cursor-not-allowed disabled:opacity-45 aria-disabled:cursor-not-allowed aria-disabled:opacity-45",
];

// 外观（variant）：颜色、轮廓和交互状态。
const outlinedControl =
  "border-control-border bg-control not-disabled:not-aria-disabled:hover:border-muted-foreground";

const buttonVariants = cva([buttonBase, "gap-1.5 py-0"], {
  variants: {
    variant: {
      primary:
        "bg-primary text-primary-foreground not-disabled:not-aria-disabled:hover:bg-primary-hover border-transparent",
      ink: "border-ink-border bg-ink text-ink-foreground not-disabled:not-aria-disabled:hover:bg-ink-hover",
      secondary: [outlinedControl, "text-foreground"],
      danger:
        "border-danger-border bg-danger-soft text-danger-foreground not-disabled:not-aria-disabled:hover:border-error",
      tool: [outlinedControl, "text-muted-foreground font-medium"],
      link: "text-brand-accent border-transparent bg-transparent underline-offset-2 not-disabled:not-aria-disabled:hover:underline",
    },
    size: {
      xs: "text-xxs h-7 gap-1.25 px-2.5",
      sm: "text-xxs h-7.5 px-2.5",
      md: "h-8.5 px-3.5 text-xs",
      lg: "h-10 px-6 text-sm",
    },
    shape: {
      rect: "rounded-sm",
      circle: "aspect-square rounded-full px-0",
      pill: "rounded-full",
    },
  },
  // 小号文字链接的内边距、字号，以及小圆按钮的直径。
  compoundVariants: [
    {
      variant: "link",
      size: "sm",
      shape: ["rect", "pill"],
      class: "px-1.5 text-xs",
    },
    { shape: "circle", size: "sm", class: "size-8" },
  ],
  defaultVariants: { variant: "primary", size: "md", shape: "rect" },
});

type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean };

function stopActivation(event: React.SyntheticEvent) {
  event.preventDefault();
  event.stopPropagation();
}

function stopActivationKey(event: React.KeyboardEvent) {
  if (event.key === "Enter" || event.key === " ") {
    stopActivation(event);
  }
}

const disabledEvents = {
  onClickCapture: stopActivation,
  onAuxClickCapture: stopActivation,
  onKeyDownCapture: stopActivationKey,
  onKeyUpCapture: stopActivationKey,
};

function cloneDisabledChild(
  child: React.ReactElement<React.HTMLProps<HTMLElement>>,
  disabled: boolean | undefined,
  fallbackRole: React.AriaRole | undefined,
  fallbackTabIndex: number | undefined,
) {
  const isLink = child.type === "a" && child.props.href != null;
  const tabIndex = disabled
    ? -1
    : (child.props.tabIndex ?? fallbackTabIndex ?? (isLink ? 0 : undefined));

  return React.cloneElement(child, {
    ...disabledEvents,
    "aria-disabled": true,
    ...(disabled && child.type === "button" ? { disabled: true } : undefined),
    ...(isLink ? { href: undefined, role: child.props.role ?? fallbackRole ?? "link" } : undefined),
    tabIndex,
  });
}

function Button({
  className,
  variant = "primary",
  size = "md",
  shape = "rect",
  asChild = false,
  children,
  disabled,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  const child =
    asChild && React.isValidElement<React.HTMLProps<HTMLElement>>(children) ? children : null;
  const ariaDisabled = child?.props["aria-disabled"] ?? props["aria-disabled"];
  const isDisabled =
    Boolean(asChild && disabled) || ariaDisabled === true || ariaDisabled === "true";
  const guard = isDisabled ? disabledEvents : undefined;
  const content =
    child && guard ? cloneDisabledChild(child, disabled, props.role, props.tabIndex) : children;

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      data-shape={shape}
      className={cn(buttonVariants({ variant, size, shape }), className)}
      disabled={child?.type === "a" ? undefined : disabled}
      {...props}
      onPointerDown={withPointerFocus(props.onPointerDown)}
      {...guard}
    >
      {content}
    </Comp>
  );
}

export { Button, buttonVariants };
