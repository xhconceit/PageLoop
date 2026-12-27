import { Select as Menu } from "radix-ui";
import { type ComponentProps, type SelectHTMLAttributes, useContext, useRef } from "react";
import { useOverlayTouchGuard } from "../hooks/use-overlay-touch-guard";
import { type SelectOption, useDropdown, useSelectField } from "../hooks/use-select-field";
import { isFieldDisabled } from "../lib/disabled";
import { singleLineFieldStyles } from "../lib/field-styles";
import { cn } from "../lib/utils";
import { Icon } from "./icon";
import { OverlayContainer } from "./internal/overlay-container";

type NativeProps = ComponentProps<"select">;
type Selection<Value> =
  | { value: Value; defaultValue?: never; onChange: NonNullable<NativeProps["onChange"]> }
  | { value?: never; defaultValue?: Value; onChange?: NativeProps["onChange"] };

type FieldEvents =
  | "onInput"
  | "onInputCapture"
  | "onChangeCapture"
  | "onInvalid"
  | "onInvalidCapture";
type ControlProps = Omit<
  SelectHTMLAttributes<HTMLButtonElement | HTMLSelectElement>,
  FieldEvents | "dangerouslySetInnerHTML" | "multiple" | "value" | "defaultValue" | "onChange"
> &
  Pick<NativeProps, FieldEvents | "ref">;
type SingleProps = ControlProps & { multiple?: false } & Selection<string | number>;
type SelectProps = SingleProps | (ControlProps & { multiple: true } & Selection<readonly string[]>);

function MenuOption({ item }: { item: SelectOption }) {
  return (
    <Menu.Item
      value={item.id}
      textValue={item.label}
      disabled={item.disabled}
      className="data-highlighted:bg-practice-surface data-disabled:text-field-disabled-foreground flex min-h-8 cursor-default items-center rounded-sm px-2 py-1 text-xs font-normal outline-none select-none"
    >
      <Menu.ItemText>{item.label}</Menu.ItemText>
    </Menu.Item>
  );
}

function OptionList({ options }: { options: SelectOption[] }) {
  if (!options.length) {
    return <div className="text-muted-foreground px-2 py-1 text-xs">暂无其他选项</div>;
  }

  type Group = { id: string; label: string; items: SelectOption[] };
  const rows: (Group | SelectOption)[] = [];
  for (const option of options) {
    const previous = rows.at(-1);
    if (!option.group) {
      rows.push(option);
    } else if (previous && "items" in previous && previous.id === option.group.id) {
      previous.items.push(option);
    } else {
      rows.push({ ...option.group, items: [option] });
    }
  }
  return rows.map((row) =>
    "items" in row ? (
      <Menu.Group key={row.id}>
        <Menu.Label className="text-xxs text-muted-foreground px-2 py-1">{row.label}</Menu.Label>
        {row.items.map((item) => (
          <MenuOption key={item.id} item={item} />
        ))}
      </Menu.Group>
    ) : (
      <MenuOption key={row.id} item={row} />
    ),
  );
}

function Dropdown({
  children,
  className,
  hidden,
  ref,
  disabled: disabledProp,
  required,
  form,
  name,
  autoComplete,
  size,
  multiple,
  value,
  defaultValue,
  onChange,
  onChangeCapture,
  onInput,
  onInputCapture,
  onInvalid,
  onInvalidCapture,
  ...triggerProps
}: SingleProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const disabled = isFieldDisabled({
    disabled: disabledProp,
    "aria-disabled": triggerProps["aria-disabled"],
  });
  const portal = useContext(OverlayContainer);
  const touchGuard = useOverlayTouchGuard();
  const { attach, options, selected, choose, handleChange } = useDropdown(ref, value);
  const choices = options.filter((item) => !item.hidden && item.id !== selected?.id);
  // 受控值暂时不在选项中时，原生字段和触发器共用同一个后备项，跳过整个禁用分组。
  const fieldValue = value === undefined ? undefined : (selected?.value ?? value);
  const { dir } = triggerProps;

  return (
    <span hidden={hidden} className="relative block min-w-0">
      {/* 隐藏或禁用时销毁打开的菜单和焦点限制，原生字段保持挂载以保留非受控值。 */}
      <Menu.unstable_Provider
        key={disabled || hidden ? "inactive" : "active"}
        value=""
        onValueChange={choose}
        disabled={disabled}
        required={required}
        dir={dir === "ltr" || dir === "rtl" ? dir : undefined}
      >
        <Menu.Trigger
          {...triggerProps}
          ref={trigger}
          data-slot="select"
          form={form}
          className={cn(
            singleLineFieldStyles,
            "flex items-center justify-between gap-2 text-start enabled:cursor-pointer",
            className,
          )}
        >
          <span data-slot="select-value" className="truncate">
            {selected?.label}
          </span>
          <Menu.Icon asChild>
            <Icon name="chevron-down" className="text-muted-foreground" />
          </Menu.Icon>
        </Menu.Trigger>
        <Menu.Portal container={portal}>
          <Menu.Content
            {...touchGuard}
            position="popper"
            align="start"
            sideOffset={4}
            collisionPadding={8}
            className="border-control-border bg-control text-foreground z-40 max-h-(--radix-select-content-available-height) w-(--radix-select-trigger-width) overflow-hidden rounded-md border font-sans shadow-md"
          >
            <Menu.Viewport className="p-1">
              <OptionList options={choices} />
            </Menu.Viewport>
          </Menu.Content>
        </Menu.Portal>
      </Menu.unstable_Provider>
      <select
        ref={attach}
        form={form}
        name={name}
        autoComplete={autoComplete}
        disabled={disabled}
        required={required}
        multiple={multiple}
        size={size}
        value={fieldValue}
        defaultValue={defaultValue}
        aria-hidden="true"
        tabIndex={-1}
        className="pointer-events-none sr-only"
        onFocus={() => trigger.current?.focus()}
        onChange={(event) => {
          handleChange(event.currentTarget);
          onChange?.(event);
        }}
        onInput={onInput}
        onInputCapture={onInputCapture}
        onChangeCapture={onChangeCapture}
        onInvalid={onInvalid}
        onInvalidCapture={onInvalidCapture}
      >
        {children}
      </select>
    </span>
  );
}

function Listbox({ ref, ...props }: SelectProps) {
  const { attach } = useSelectField(ref, { controlled: props.value !== undefined });
  return (
    <select
      {...props}
      disabled={isFieldDisabled(props)}
      ref={attach}
      data-slot="select"
      className={cn(singleLineFieldStyles, "h-auto py-1 dark:h-auto", props.className)}
    />
  );
}

function Select(props: SelectProps) {
  if (props.multiple || (props.size ?? 0) > 1) {
    return <Listbox {...props} />;
  }
  return <Dropdown {...props} />;
}

export { Select };
