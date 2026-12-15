import { type Ref, useImperativeHandle, useLayoutEffect, useRef } from "react";

export function useChoiceField(
  ref: Ref<HTMLInputElement> | undefined,
  checked: boolean | undefined,
  indeterminate?: boolean,
) {
  const field = useRef<HTMLInputElement>(null);
  // 原生表单重置会读取 defaultChecked，提交后立即重置也应保留当前受控值。
  useLayoutEffect(() => {
    if (field.current && checked !== undefined) {
      field.current.defaultChecked = checked;
    }
  }, [checked]);
  // 先同步部分选中状态，确保调用方拿到的节点已经和界面一致。
  useLayoutEffect(() => {
    if (field.current && indeterminate !== undefined) {
      field.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);
  useImperativeHandle<HTMLInputElement | null, HTMLInputElement | null>(
    ref,
    () => field.current,
    [],
  );
  return field;
}
