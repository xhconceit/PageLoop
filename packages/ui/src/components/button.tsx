import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import { withPointerFocus } from "../lib/pointer-focus";
import { cn } from "../lib/utils";

const buttonBase = [
  // 布局：使用行内弹性布局，内容水平、垂直居中；按钮不收缩，文字不换行。
  "inline-flex shrink-0 items-center justify-center whitespace-nowrap",
  // 基础外观：使用手形指针、1px 边框和半粗体无衬线字体。
  "cursor-pointer border font-sans font-semibold",
  // 动效：颜色变化使用快速过渡，用户开启减少动态效果时关闭过渡。
  "transition-colors duration-fast ease-standard motion-reduce:transition-none",
  // 焦点：需要显示焦点时，在按钮外侧 2px 处绘制 2px 宽的主题强调色轮廓。
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent",
  // 禁用态：显示禁止操作的指针，并将按钮的不透明度降至 45%。
  "button-disabled:cursor-not-allowed button-disabled:opacity-45",
];

// 外观（variant）：颜色、轮廓和交互状态。
const outlinedControl =
  "border-control-border bg-control button-enabled:hover:border-muted-foreground";

const buttonVariants = cva([buttonBase, "gap-1.5 py-0"], {
  variants: {
    variant: {
      primary:
        "border-transparent bg-primary text-primary-foreground button-enabled:hover:bg-primary-hover",
      ink: "border-ink-border bg-ink text-ink-foreground button-enabled:hover:bg-ink-hover",
      secondary: [outlinedControl, "text-foreground"],
      danger:
        "border-danger-border bg-danger-soft text-danger-foreground button-enabled:hover:border-error",
      tool: [outlinedControl, "font-medium text-muted-foreground"],
      link: "border-transparent bg-transparent text-brand-accent underline-offset-2 button-enabled:hover:underline",
    },
    size: {
      xs: "h-7 gap-1.25 px-2.5 text-xxs",
      sm: "h-7.5 px-2.5 text-xxs",
      md: "h-8.5 px-3.5 text-xs",
      lg: "h-10 px-6 text-sm",
    },
    shape: {
      rect: "rounded-sm",
      circle: "aspect-square rounded-circle px-0",
      pill: "rounded-pill",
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
      onPointerDown={withPointerFocus(props.onPointerDown)}
      {...guard}
    >
      {content}
    </Comp>
  );
}

export { Button, buttonVariants };
