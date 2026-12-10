import { Tabs as TabsPrimitive } from "radix-ui";
import { type ComponentProps, useState } from "react";
import { cn } from "../lib/utils";
import { Segment, Segments, type SegmentsProps } from "./segments";

type TabsProps = ComponentProps<typeof TabsPrimitive.Root> &
  ({ defaultValue: string } | { value: string });
type TabsListProps = ComponentProps<typeof TabsPrimitive.List> &
  Pick<SegmentsProps, "variant" | "size" | "shape"> &
  ({ "aria-label": string } | { "aria-labelledby": string });

function Tabs({ className, ...props }: TabsProps) {
  return <TabsPrimitive.Root {...props} data-slot="tabs" className={cn("min-w-0", className)} />;
}

function TabsList({ asChild, variant, size, shape, children, ...props }: TabsListProps) {
  return (
    <TabsPrimitive.List {...props} asChild>
      <Segments asChild={asChild} data-slot="tabs-list" variant={variant} size={size} shape={shape}>
        {children}
      </Segments>
    </TabsPrimitive.List>
  );
}

function TabsTrigger({
  asChild,
  className,
  children,
  onMouseDown,
  onKeyDown,
  onBlur,
  ...props
}: ComponentProps<typeof TabsPrimitive.Trigger>) {
  const [pointerFocused, setPointerFocused] = useState(false);

  return (
    <TabsPrimitive.Trigger
      {...props}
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
        asChild={asChild}
        data-slot="tabs-trigger"
        className={cn(pointerFocused && "focus-visible:outline-none", className)}
      >
        {children}
      </Segment>
    </TabsPrimitive.Trigger>
  );
}

function TabsContent({ className, ...props }: ComponentProps<typeof TabsPrimitive.Content>) {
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
