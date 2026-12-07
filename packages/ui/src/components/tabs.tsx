import { useLayoutEffect, useRef, type ComponentProps } from "react";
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
    let previousTab: HTMLElement | null = null;

    function align() {
      const active = list.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      if (active !== previousTab) {
        // 首次直接对齐标签，后续切换才启用滑动。
        indicator.toggleAttribute("data-slide", Boolean(active && previousTab));
        previousTab = active;
      }
      indicator.hidden = !active;
      if (!active) return;

      const tab = active.getBoundingClientRect();
      const track = list.getBoundingClientRect();
      // 用列表内的坐标定位，列表横向滚动后胶囊仍与标签对齐。
      const x = tab.left - track.left - list.clientLeft + list.scrollLeft;
      const y = tab.top - track.top - list.clientTop + list.scrollTop;
      indicator.style.transform = `translate(${x}px, ${y}px)`;
      indicator.style.width = `${tab.width}px`;
      indicator.style.height = `${tab.height}px`;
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
        "pointer-events-none absolute top-0 left-0 -z-1 rounded-pill bg-control shadow-xs",
        "motion-safe:data-slide:transition-[transform,width] motion-safe:data-slide:duration-normal motion-safe:data-slide:ease-layout",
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
        "bg-muted-foreground/10 dark:bg-practice-surface aria-[orientation=vertical]:flex-col aria-[orientation=vertical]:items-center",
        className,
      )}
    >
      <TabsIndicator />
      <Slot.Slottable>{children}</Slot.Slottable>
    </TabsPrimitive.List>
  );
}

function TabsTrigger({ className, ...props }: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      {...props}
      data-slot="tabs-trigger"
      className={cn(
        "shrink-0 cursor-pointer whitespace-nowrap rounded-pill px-3 py-1 font-sans text-xs text-muted-foreground",
        "aria-selected:font-semibold aria-selected:text-foreground",
        "enabled:hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-accent",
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
