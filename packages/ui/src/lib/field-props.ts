import type { ChangeEventHandler, ComponentProps } from "react";

type ControlledField<Element> =
  | { onChange: ChangeEventHandler<Element> }
  | { readOnly: true }
  | { disabled: true };

export type TextValueProps<Element, Value> =
  | ({ value: Value; defaultValue?: never } & ControlledField<Element>)
  | { value?: never; defaultValue?: Value };

// 单选框和复选框的 value 用于表单提交，是否选中只由 checked 控制。
export type ChoiceProps = Omit<
  ComponentProps<"input">,
  | "type"
  | "children"
  | "dangerouslySetInnerHTML"
  | "value"
  | "defaultValue"
  | "checked"
  | "defaultChecked"
> & { value?: string | number } & (
    | ({ checked: boolean; defaultChecked?: never } & ControlledField<HTMLInputElement>)
    | { checked?: never; defaultChecked?: boolean }
  );

export type SingleSelection =
  | { value: string; defaultValue?: never; onValueChange: (value: string) => void }
  | { value?: never; defaultValue?: string | undefined; onValueChange?: (value: string) => void };
