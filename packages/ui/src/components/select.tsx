import { Select as Menu } from "radix-ui";
import {
  type ComponentProps,
  type ReactElement,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { singleLineFieldStyles } from "../lib/field-styles";
import { cn } from "../lib/utils";
import { Icon } from "./icon";

type SelectProps = ComponentProps<"select">;

// 从实际 option 读取文本和值，也支持动态选项、optgroup 和空字符串选项。
function menuItems(parent: HTMLSelectElement | HTMLOptGroupElement): ReactElement[] {
  return Array.from(parent.children).flatMap((child) => {
    if (child instanceof HTMLOptGroupElement && !child.hidden) {
      const items = menuItems(child);
      const firstItem = items[0];
      if (!firstItem) {
        return [];
      }
      return [
        <Menu.Group key={`group-${child.label}-${String(firstItem.key)}`}>
          <Menu.Label className="text-xxs text-muted-foreground px-2 py-1">
            {child.label}
          </Menu.Label>
          {items}
        </Menu.Group>,
      ];
    }
    if (!(child instanceof HTMLOptionElement) || child.hidden || child.selected) {
      return [];
    }
    return [
      <Menu.Item
        key={`option-${child.index}-${child.value}`}
        value={String(child.index)}
        textValue={child.label}
        disabled={child.matches(":disabled")}
        className="data-highlighted:bg-practice-surface data-disabled:text-field-disabled-foreground flex min-h-8 cursor-default items-center rounded-sm px-2 py-1 text-xs font-normal outline-none select-none"
      >
        <Menu.ItemText>{child.label}</Menu.ItemText>
      </Menu.Item>,
    ];
  });
}

function Dropdown({
  children,
  className,
  id,
  hidden,
  style,
  title,
  tabIndex,
  autoFocus,
  ref,
  disabled,
  required,
  form,
  value,
  defaultValue,
  onChange,
  ...props
}: SelectProps) {
  const field = useRef<HTMLSelectElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const controlledValue = useRef(value);
  const [selection, setSelection] = useState<{
    label: string;
    index: number;
    items: ReactElement[];
    portal: HTMLElement | null;
  }>({
    index: -1,
    label: "",
    items: [],
    portal: null,
  });
  const assignFieldRef = useCallback(
    (node: HTMLSelectElement | null) => {
      field.current = node;
      if (typeof ref === "function") {
        return ref(node);
      }
      if (ref) {
        ref.current = node;
      }
    },
    [ref],
  );

  const syncSelection = useCallback(() => {
    const select = field.current;
    if (!select) {
      return;
    }
    const index = select.selectedIndex;
    const label = select.options[index]?.label ?? "";
    // 弹窗内的菜单随当前遮罩分层，避开弹窗内容区的滚动裁剪。
    const portal = select.closest<HTMLElement>('[data-slot="dialog-overlay"]');
    setSelection({ index, label, items: menuItems(select), portal });
  }, []);

  useLayoutEffect(() => {
    const select = field.current;
    if (!select) {
      return;
    }
    const observer = new MutationObserver(syncSelection);
    observer.observe(select, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
    });
    return () => observer.disconnect();
  }, [syncSelection]);

  useLayoutEffect(() => {
    const select = field.current;
    const owner = select?.form;
    if (!select || !owner) {
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    function afterReset() {
      // 浏览器在 reset 事件结束后才恢复 option 的默认选中项。
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (value != null && field.current) {
          field.current.value = String(value);
        }
        syncSelection();
      }, 0);
    }
    owner.addEventListener("reset", afterReset);
    return () => {
      owner.removeEventListener("reset", afterReset);
      clearTimeout(timer);
    };
  }, [value, syncSelection]);

  useLayoutEffect(() => {
    controlledValue.current = value;
    syncSelection();
  }, [value, syncSelection]);

  function choose(item: string) {
    const select = field.current;
    if (!select) {
      return;
    }
    const index = Number(item);
    if (index < 0 || index === select.selectedIndex || select.matches(":disabled")) {
      return;
    }
    select.selectedIndex = index;
    select.dispatchEvent(new Event("input", { bubbles: true }));
    select.dispatchEvent(new Event("change", { bubbles: true }));
    // onChange 可以接受、转换或拒绝这次选择。受控时以页面最终传入的值为准。
    if (controlledValue.current != null) {
      select.value = String(controlledValue.current);
    }
    syncSelection();
  }

  return (
    <span hidden={hidden} className="relative block min-w-0">
      {/* 使用同一个原生字段处理表单和 change 事件，Radix 管理可见的触发器和选项。 */}
      <Menu.unstable_Provider
        value={String(selection.index)}
        onValueChange={choose}
        disabled={disabled}
        required={required}
        dir={props.dir === "ltr" || props.dir === "rtl" ? props.dir : undefined}
      >
        <Menu.Trigger
          ref={trigger}
          id={id}
          data-slot="select"
          style={style}
          title={title}
          tabIndex={tabIndex}
          autoFocus={autoFocus}
          form={form}
          dir={props.dir}
          aria-label={props["aria-label"]}
          aria-labelledby={props["aria-labelledby"]}
          aria-describedby={props["aria-describedby"]}
          aria-invalid={props["aria-invalid"]}
          className={cn(
            singleLineFieldStyles,
            "flex items-center justify-between gap-2 text-start enabled:cursor-pointer",
            className,
          )}
        >
          <span className="truncate">{selection.label}</span>
          <Menu.Icon asChild>
            <Icon name="chevron-down" className="text-muted-foreground" />
          </Menu.Icon>
        </Menu.Trigger>
        <Menu.Portal container={selection.portal}>
          <Menu.Content
            position="popper"
            align="start"
            sideOffset={4}
            collisionPadding={8}
            className="border-control-border bg-control text-foreground z-(--z-popover) max-h-(--radix-select-content-available-height) w-(--radix-select-trigger-width) overflow-hidden rounded-md border font-sans shadow-md"
          >
            <Menu.Viewport className="p-1">
              {selection.items.length ? (
                selection.items
              ) : (
                <div className="text-muted-foreground px-2 py-1 text-xs">暂无其他选项</div>
              )}
            </Menu.Viewport>
          </Menu.Content>
        </Menu.Portal>
      </Menu.unstable_Provider>
      <select
        {...props}
        ref={assignFieldRef}
        form={form}
        disabled={disabled}
        required={required}
        value={value}
        defaultValue={defaultValue}
        aria-hidden="true"
        tabIndex={-1}
        className="pointer-events-none sr-only"
        onFocus={(event) => {
          props.onFocus?.(event);
          trigger.current?.focus();
        }}
        onChange={(event) => {
          onChange?.(event);
          syncSelection();
        }}
      >
        {children}
      </select>
    </span>
  );
}

function Select(props: SelectProps) {
  if (props.multiple || (props.size ?? 0) > 1) {
    return (
      <select
        {...props}
        data-slot="select"
        className={cn(singleLineFieldStyles, "h-auto py-1 dark:h-auto", props.className)}
      />
    );
  }
  return <Dropdown {...props} />;
}

export { Select };
