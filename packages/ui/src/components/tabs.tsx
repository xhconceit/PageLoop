import { Tabs as TabsPrimitive } from "radix-ui";
import { type ComponentProps, createContext, type ReactNode, useContext, useState } from "react";
import { isAriaDisabled, isFieldDisabled, isSlotDisabled } from "../lib/disabled";
import type { SingleSelection } from "../lib/field-props";
import type { WithSlot } from "../lib/slot-props";
import { cn } from "../lib/utils";
import { Segment, Segments, type SegmentsProps } from "./segments";

type TabsProps = WithSlot<
  Omit<ComponentProps<typeof TabsPrimitive.Root>, "value" | "defaultValue" | "onValueChange">
> &
  SingleSelection &
  ({ defaultValue: string } | { value: string });
type TabsListProps = WithSlot<ComponentProps<typeof TabsPrimitive.List>> &
  Pick<SegmentsProps, "variant" | "size" | "shape"> &
  ({ "aria-label": string } | { "aria-labelledby": string });

const TabsDisabled = createContext(false);

function Tabs({ className, ...props }: TabsProps) {
  const disabled =
    isAriaDisabled(props["aria-disabled"]) || isSlotDisabled(props.asChild, props.children);
  return (
    <TabsDisabled value={disabled}>
      <TabsPrimitive.Root {...props} data-slot="tabs" className={cn("min-w-0", className)} />
    </TabsDisabled>
  );
}

function TabsList({ asChild, variant, size, shape, children, ...props }: TabsListProps) {
  const content = asChild ? { asChild, children } : { children };
  const disabled =
    useContext(TabsDisabled) ||
    isAriaDisabled(props["aria-disabled"]) ||
    isSlotDisabled(asChild, children);
  return (
    <TabsDisabled value={disabled}>
      <TabsPrimitive.List {...props} asChild>
        <Segments
          {...content}
          disabled={disabled}
          data-slot="tabs-list"
          variant={variant}
          size={size}
          shape={shape}
        />
      </TabsPrimitive.List>
    </TabsDisabled>
  );
}

type TabsTriggerProps = WithSlot<ComponentProps<typeof TabsPrimitive.Trigger>> & {
  children: ReactNode;
};

function TabsTrigger({
  asChild,
  className,
  children,
  onMouseDown,
  onKeyDown,
  onBlur,
  ...props
}: TabsTriggerProps) {
  const [pointerFocused, setPointerFocused] = useState(false);
  const content = asChild ? { asChild, children } : { children };
  // Radix 在 mousedown 和方向键移动焦点时就会选中标签，必须先把子元素的禁用状态传给它。
  const disabled =
    useContext(TabsDisabled) || isFieldDisabled(props) || isSlotDisabled(asChild, children);

  return (
    <TabsPrimitive.Trigger
      {...props}
      disabled={disabled}
      asChild
      onMouseDown={(event) => {
        onMouseDown?.(event);
        // Radix 会在主键按下时主动聚焦，浏览器可能因此匹配 :focus-visible。
        if (!event.defaultPrevented && event.button === 0 && !event.ctrlKey) {
          setPointerFocused(true);
        }
      }}
      onKeyDown={(event) => {
        setPointerFocused(false);
        onKeyDown?.(event);
      }}
      onBlur={(event) => {
        setPointerFocused(false);
        onBlur?.(event);
      }}
    >
      <Segment
        {...content}
        data-slot="tabs-trigger"
        className={cn(pointerFocused && "focus-visible:outline-none", className)}
      />
    </TabsPrimitive.Trigger>
  );
}

function TabsContent({
  className,
  ...props
}: WithSlot<ComponentProps<typeof TabsPrimitive.Content>>) {
  return (
    <TabsPrimitive.Content
      {...props}
      data-slot="tabs-content"
      className={cn(
        "mt-3 min-w-0 rounded-sm wrap-anywhere data-[state=inactive]:hidden",
        "focus-visible:outline-brand-accent focus-visible:outline-2 focus-visible:outline-offset-2",
        className,
      )}
    />
  );
}

export { Tabs, TabsContent, TabsList, TabsTrigger };
