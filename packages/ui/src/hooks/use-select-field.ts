import { type Ref, useCallback, useImperativeHandle, useRef, useState } from "react";

export type SelectOption = {
  id: string;
  label: string;
  value: string;
  disabled: boolean;
  hidden: boolean;
  group: { id: string; label: string } | null;
};

// 子组件也可以独立更新 option。让浏览器解析文案、默认选中项和继承的禁用状态。
function observeOptions(select: HTMLSelectElement, update: (options: SelectOption[]) => void) {
  // 同名分组、空值和重复值都要能区分，选项重排时保持原有标识。
  const ids = new WeakMap<Element, string>();
  let next = 0;
  function identify(node: Element) {
    const id = ids.get(node) ?? String(++next);
    ids.set(node, id);
    return id;
  }

  function read() {
    update(
      Array.from(select.options, (option) => {
        const parent = option.parentElement;
        const group = parent instanceof HTMLOptGroupElement ? parent : null;
        return {
          id: identify(option),
          label: option.label,
          value: option.value,
          disabled: option.matches(":disabled"),
          hidden: Boolean(option.hidden || group?.hidden),
          group: group && { id: identify(group), label: group.label },
        };
      }),
    );
  }

  read();
  const observer = new MutationObserver(read);
  observer.observe(select, {
    childList: true,
    subtree: true,
    attributeFilter: ["disabled", "hidden", "label", "value"],
    characterData: true,
  });
  return () => observer.disconnect();
}

type FieldOptions = {
  controlled: boolean;
  onReset?: (index: number) => void;
  observe?: (node: HTMLSelectElement) => () => void;
};

// 事件触发时核对当前所属表单，兼容动态修改 form 和晚于选择器挂载的表单。
function listenForReset(
  select: HTMLSelectElement,
  controlled: boolean,
  onReset: FieldOptions["onReset"],
) {
  if (!controlled && !onReset) {
    return;
  }
  const root = select.getRootNode();
  let timer: ReturnType<typeof setTimeout>;
  const reset = (event: Event) => {
    if (event.target !== select.form) {
      return;
    }
    if (controlled) {
      // 浏览器在事件结束后恢复默认项。让重置后的表单立即保留 React 已提交的值。
      for (const option of select.options) {
        option.defaultSelected = option.selected;
      }
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!event.defaultPrevented && event.target === select.form) {
        onReset?.(select.selectedIndex);
      }
    }, 0);
  };
  root.addEventListener("reset", reset, true);
  return () => {
    root.removeEventListener("reset", reset, true);
    clearTimeout(timer);
  };
}

// 订阅跟随原生节点的挂载和移除，React 19 在替换节点时先执行回调 ref 的清理函数。
export function useSelectField(
  ref: Ref<HTMLSelectElement> | undefined,
  { controlled, onReset, observe }: FieldOptions,
) {
  const field = useRef<HTMLSelectElement>(null);
  const attach = useCallback(
    (select: HTMLSelectElement) => {
      field.current = select;
      const stopReset = listenForReset(select, controlled, onReset);
      const stopOptions = observe?.(select);
      return () => {
        stopOptions?.();
        stopReset?.();
        field.current = null;
      };
    },
    [controlled, onReset, observe],
  );
  useImperativeHandle<HTMLSelectElement | null, HTMLSelectElement | null>(
    ref,
    () => field.current,
    [],
  );

  function chooseIndex(index: number) {
    const select = field.current;
    const option = select?.options[index];
    if (
      !select ||
      !option ||
      option.selected ||
      option.matches(":disabled") ||
      select.matches(":disabled")
    ) {
      return;
    }
    // 保留原生表单事件，受控值由 React 在 change 处理后按调用方的结果恢复。
    select.selectedIndex = index;
    select.dispatchEvent(new Event("input", { bubbles: true }));
    select.dispatchEvent(new Event("change", { bubbles: true }));
  }

  return { attach, chooseIndex };
}

export function useDropdown(
  ref: Ref<HTMLSelectElement> | undefined,
  value: string | number | undefined,
) {
  const [options, setOptions] = useState<SelectOption[]>([]);
  const [nativeIndex, setNativeIndex] = useState(-1);
  const controlled = value !== undefined;
  const [portal, setPortal] = useState<HTMLElement | null>(null);

  // 普通重渲染保留同一份选项订阅。初次拿到节点时就读出默认项和弹窗容器。
  const observe = useCallback(
    (select: HTMLSelectElement) => {
      setPortal(select.closest<HTMLElement>('[data-slot="dialog-overlay"]'));
      return observeOptions(select, (items) => {
        setOptions(items);
        if (!controlled) {
          setNativeIndex(select.selectedIndex);
        }
      });
    },
    [controlled],
  );
  const { attach, chooseIndex } = useSelectField(ref, {
    controlled,
    onReset: setNativeIndex,
    observe,
  });

  const selected =
    value === undefined
      ? options[nativeIndex]
      : (options.find((option) => option.value === String(value)) ??
        options.find((option) => !option.disabled));

  function choose(id: string) {
    chooseIndex(options.findIndex((item) => item.id === id));
  }

  return { attach, options, selected, portal, choose, setNativeIndex };
}
