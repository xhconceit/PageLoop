import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { Slot, Tabs as TabsPrimitive } from "radix-ui";
import { cn } from "../lib/utils";

type TabsProps = ComponentProps<typeof TabsPrimitive.Root> & ({ defaultValue: string } | { value: string });
type TabsListProps = ComponentProps<typeof TabsPrimitive.List> & ({ "aria-label": string } | { "aria-labelledby": string });

function Tabs({ className, ...props }: TabsProps) {
  return <TabsPrimitive.Root {...props} data-slot="tabs" className={cn("min-w-0", className)} />;
}

function TabsIndicator() {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const indicator = ref.current!;
    const list = indicator.parentElement!;

    function align() {
      const active = list.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      if (!active) {
        indicator.hidden = true;
        return;
      }

      const tab = active.getBoundingClientRect();
      const track = list.getBoundingClientRect();
      // 用列表内的坐标定位，列表横向滚动后胶囊仍与标签对齐。
      const x = tab.left - track.left - list.clientLeft + list.scrollLeft;
      const y = tab.top - track.top - list.clientTop + list.scrollTop;
      indicator.style.transform = `translate(${x}px, ${y}px)`;
      indicator.style.width = `${tab.width}px`;
      indicator.style.height = `${tab.height}px`;
      // 首次先定位再显示，之后复用同一个胶囊，连续切换也能从当前位置滑动。
      indicator.hidden = false;
    }

    const resize = new ResizeObserver(align);
    function observeTabs() {
      resize.disconnect();
      resize.observe(list);
      list.querySelectorAll('[role="tab"]').forEach((tab) => resize.observe(tab));
    }

    const changes = new MutationObserver((records) => {
      if (records.some((record) => record.type === "childList")) observeTabs();
      align();
    });
    changes.observe(list, {
      subtree: true, childList: true, attributes: true,
      attributeFilter: ["aria-selected", "aria-orientation", "dir"],
    });
    observeTabs();
    align();
    return () => {
      changes.disconnect();
      resize.disconnect();
    };
  }, []);

  return (
    <span
      ref={ref} data-slot="tabs-indicator" aria-hidden="true" hidden
      className={cn(
        "pointer-events-none absolute top-0 left-0 z-0 rounded-pill bg-control shadow-xs dark:bg-control-border",
        "transition-[transform,width] duration-normal ease-in-out motion-reduce:transition-none",
      )}
    />
  );
}

function TabsList({ className, children, ...props }: TabsListProps) {
  return (
    <TabsPrimitive.List
      {...props}
      data-slot="tabs-list"
      className={cn(
        "relative isolate inline-flex max-w-full items-stretch gap-1 overflow-x-auto rounded-pill p-0.75 align-middle",
        "bg-muted-foreground/15 dark:bg-practice-surface aria-[orientation=vertical]:flex-col aria-[orientation=vertical]:items-center",
        className,
      )}
    >
      <TabsIndicator />
      <Slot.Slottable>{children}</Slot.Slottable>
    </TabsPrimitive.List>
  );
}

function TabsTrigger({ className, onMouseDown, onKeyDown, onBlur, ...props }: ComponentProps<typeof TabsPrimitive.Trigger>) {
  const [pointerFocused, setPointerFocused] = useState(false);

  return (
    <TabsPrimitive.Trigger
      {...props}
      data-slot="tabs-trigger"
      onMouseDown={(event) => {
        onMouseDown?.(event);
        // Radix 会在主键按下时主动聚焦，浏览器可能因此匹配 :focus-visible。
        if (!event.defaultPrevented && event.button === 0 && !event.ctrlKey) setPointerFocused(true);
      }}
      onKeyDown={(event) => {
        setPointerFocused(false);
        onKeyDown?.(event);
      }}
      onBlur={(event) => {
        setPointerFocused(false);
        onBlur?.(event);
      }}
      className={cn(
        "relative shrink-0 cursor-pointer whitespace-nowrap rounded-pill px-3 py-1 font-sans text-xs text-muted-foreground",
        "aria-selected:font-semibold aria-selected:text-foreground",
        "enabled:hover:text-foreground",
        pointerFocused ? "outline-none" : "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-accent",
        "disabled:cursor-not-allowed disabled:text-field-disabled-foreground forced-colors:aria-selected:underline",
        className,
      )}
    />
  );
}

function TabsContent({ className, ...props }: ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      {...props}
      data-slot="tabs-content"
      className={cn(
        "mt-3 min-w-0 wrap-anywhere rounded-sm data-[state=inactive]:hidden",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent",
        className,
      )}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent };
