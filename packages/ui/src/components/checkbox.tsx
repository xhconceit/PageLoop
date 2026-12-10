import { type ComponentProps, useCallback, useLayoutEffect, useRef } from "react";
import { choiceControlStyles } from "../lib/field-styles";
import { withPointerFocus } from "../lib/pointer-focus";
import { cn } from "../lib/utils";

type CheckboxProps = Omit<ComponentProps<"input">, "type" | "children"> & {
  indeterminate?: boolean;
};

function Checkbox({ className, indeterminate = false, onChange, ref, ...props }: CheckboxProps) {
  const input = useRef<HTMLInputElement>(null);
  // 部分选中是原生 DOM 属性，由页面根据子项的勾选情况计算。
  useLayoutEffect(() => {
    if (input.current) {
      input.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);
  const assignRef = useCallback(
    (node: HTMLInputElement | null) => {
      input.current = node;
      if (typeof ref === "function") {
        return ref(node);
      }
      if (ref) {
        ref.current = node;
      }
    },
    [ref],
  );

  return (
    <input
      {...props}
      onPointerDown={withPointerFocus(props.onPointerDown)}
      ref={assignRef}
      type="checkbox"
      data-slot="checkbox"
      onChange={(event) => {
        // 浏览器激活控件时会清除部分选中。页面更新 prop 前仍按传入值显示。
        if (indeterminate) {
          event.currentTarget.indeterminate = true;
        }
        onChange?.(event);
      }}
      className={cn(
        choiceControlStyles,
        "inline-grid place-content-center rounded-xs indeterminate:border-current indeterminate:bg-current",
        // 勾号和横线分别表示全选和部分选中，强制颜色模式使用系统标记。
        "before:border-primary-foreground before:hidden before:h-2.5 before:w-1.5 before:-translate-y-px before:rotate-45 before:border-r-2 before:border-b-2",
        "not-forced-colors:checked:not-indeterminate:before:block",
        "after:bg-primary-foreground after:hidden after:h-0.5 after:w-2 not-forced-colors:indeterminate:after:block",
        className,
      )}
    />
  );
}

export { Checkbox };
