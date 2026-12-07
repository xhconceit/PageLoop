import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import { cn } from "../lib/utils";

// 基础类：所有按钮共用的布局、字体和交互反馈。
const buttonBase = [
  "inline-flex shrink-0 items-center justify-center whitespace-nowrap",
  "cursor-pointer border font-sans font-semibold",
  "transition-colors duration-fast ease-standard motion-reduce:transition-none",
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent",
  "button-disabled:cursor-not-allowed button-disabled:opacity-45",
];

// 外观（variant）：颜色、轮廓和交互状态。
const outlinedControl =
  "border-control-border bg-control button-enabled:hover:border-muted-foreground";
const buttonAppearances = {
  primary:
    "border-transparent bg-primary text-primary-foreground button-enabled:hover:bg-primary-hover",
  ink: "border-ink-border bg-ink text-ink-foreground button-enabled:hover:bg-ink-hover",
  secondary: [outlinedControl, "text-foreground"],
  danger:
    "border-danger-border bg-danger-soft text-danger-foreground button-enabled:hover:border-error",
  tool: [outlinedControl, "font-medium text-muted-foreground"],
  link: "border-transparent bg-transparent text-brand-accent underline-offset-2 button-enabled:hover:underline",
};

// 尺寸（size）：从小到大四档，默认 md。文字按钮和图标按钮共用这四档。
const buttonSizes = {
  xs: "h-7 gap-1.25 px-2.5 text-xxs",
  sm: "h-7.5 px-2.5 text-xxs",
  md: "h-8.5 px-3.5 text-xs",
  lg: "h-10 px-6 text-sm",
};

// 形状（shape）：矩形保留常规圆角，圆形图标按钮用高度确定宽度。
const buttonShapes = {
  rect: "rounded-sm",
  circle: "aspect-square rounded-circle px-0",
  pill: "rounded-pill",
};

const buttonVariants = cva([buttonBase, "gap-1.5 py-0"], {
  variants: {
    variant: buttonAppearances,
    size: buttonSizes,
    shape: buttonShapes,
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
    asChild && React.isValidElement<React.HTMLProps<HTMLElement>>(children)
      ? children
      : null;
  const ariaDisabled = child?.props["aria-disabled"] ?? props["aria-disabled"];
  const guard =
    (asChild && disabled) || ariaDisabled === true || ariaDisabled === "true"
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
      ...(isLink && {
        href: undefined,
        role: child.props.role ?? props.role ?? "link",
      }),
      tabIndex: disabled
        ? -1
        : (child.props.tabIndex ?? props.tabIndex ?? (isLink ? 0 : undefined)),
    });
  }

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      data-shape={shape}
      className={cn(buttonVariants({ variant, size, shape }), className)}
      disabled={child?.type === "a" ? undefined : disabled}
      {...props}
      {...guard}
    >
      {content}
    </Comp>
  );
}

export { Button, buttonVariants };
