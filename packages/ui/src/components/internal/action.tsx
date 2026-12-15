import { Slot } from "radix-ui";
import {
  type ComponentProps,
  cloneElement,
  type HTMLAttributes,
  type HTMLProps,
  isValidElement,
  type KeyboardEventHandler,
  type ReactElement,
  type SyntheticEvent,
} from "react";
import { isAriaDisabled } from "../../lib/disabled";

export type NativeActionProps = ComponentProps<"button"> & { asChild?: false };
export type SlottedActionProps = ComponentProps<typeof Slot.Root> & {
  asChild: true;
  children: ReactElement;
  disabled?: boolean | undefined;
};

export function stopActivation(event: SyntheticEvent) {
  event.preventDefault();
  event.stopPropagation();
}

function guardKey(handler?: KeyboardEventHandler<HTMLElement>): KeyboardEventHandler<HTMLElement> {
  return (event) => {
    if (event.key === "Enter" || event.key === " ") {
      stopActivation(event);
    } else {
      handler?.(event);
    }
  };
}

function disabledEvents(props: HTMLAttributes<HTMLElement>) {
  return {
    onClickCapture: stopActivation,
    onAuxClickCapture: stopActivation,
    onKeyDownCapture: guardKey(props.onKeyDownCapture),
    onKeyUpCapture: guardKey(props.onKeyUpCapture),
  };
}

// 原生按钮有 disabled 行为。aria-disabled 仍可聚焦，子链接还要移除导航目标。
export function Action(props: NativeActionProps | SlottedActionProps) {
  if (!props.asChild) {
    const { asChild, ...button } = props;
    const guard = isAriaDisabled(button["aria-disabled"]) ? disabledEvents(button) : undefined;
    return <button {...button} {...guard} />;
  }

  const { asChild, children, disabled, ...slot } = props;
  if (!isValidElement<HTMLProps<HTMLElement>>(children)) {
    throw new Error("asChild 需要一个可接收属性的子元素");
  }
  const child = children.props;
  if (
    !disabled &&
    !isAriaDisabled(slot["aria-disabled"]) &&
    !isAriaDisabled(child["aria-disabled"])
  ) {
    return <Slot.Root {...slot}>{children}</Slot.Root>;
  }

  const isLink = children.type === "a" && child.href != null;
  const acceptsDisabled = children.type === "button" || typeof children.type !== "string";
  const tabIndex = child.tabIndex ?? slot.tabIndex ?? (isLink ? 0 : undefined);
  // Slot 先执行子元素事件，再执行外层事件。两处都只拦截激活操作。
  const blocked = cloneElement(children, {
    ...disabledEvents(child),
    "aria-disabled": true,
    ...(disabled && acceptsDisabled && { disabled: true }),
    ...(isLink && { href: undefined, role: child.role ?? slot.role ?? "link" }),
    tabIndex: disabled ? -1 : tabIndex,
  });
  return (
    <Slot.Root {...slot} {...disabledEvents(slot)}>
      {blocked}
    </Slot.Root>
  );
}
