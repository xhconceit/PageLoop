import { type AriaAttributes, isValidElement, type ReactNode } from "react";

export function isAriaDisabled(value: AriaAttributes["aria-disabled"]) {
  return value === true || value === "true";
}

type Disableable = Pick<AriaAttributes, "aria-disabled"> & { disabled?: boolean | undefined };

// 表单字段交给浏览器同时处理输入、Tab 顺序和提交。
export function isFieldDisabled(props: Disableable) {
  return props.disabled === true || isAriaDisabled(props["aria-disabled"]);
}

export function isSlotDisabled(asChild: boolean | undefined, children: ReactNode) {
  return (
    asChild === true && isValidElement<Disableable>(children) && isFieldDisabled(children.props)
  );
}
