import { createContext, useContext, useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { Slot } from "radix-ui";
import { cn } from "../lib/utils";

const appearances = {
  pill: {
    track: "gap-1 overflow-auto rounded-pill bg-muted-foreground/15 p-0.75 dark:bg-practice-surface data-[orientation=vertical]:rounded-md",
    item: "rounded-pill px-3 py-1 text-xs enabled:hover:text-foreground segment-active:text-foreground",
    indicator: "",
  },
  rail: {
    track: "gap-1 rounded-md border border-control-border bg-practice-surface px-1 py-1.5",
    item: "min-w-8.5 rounded-sm px-1 py-1.25 text-xxs font-normal enabled:hover:text-brand-accent segment-active:text-brand-accent",
    indicator: "rounded-sm",
  },
  toolbar: {
    track: "w-max flex-wrap gap-0.5 rounded-md border border-control-border bg-background p-1 shadow-md dark:bg-control dark:shadow-none",
    item: "rounded-sm px-2.5 py-1.25 text-xxs font-medium enabled:hover:text-brand-accent segment-active:font-medium segment-active:text-brand-accent",
    indicator: "rounded-sm bg-accent-soft shadow-none dark:bg-accent-soft",
  },
};

type GroupVariant = keyof typeof appearances;

type SegmentsContextValue = {
  variant: GroupVariant;
  disabled: boolean;
  value: string | undefined;
  select: (value: string) => void;
};
const SegmentsContext = createContext<SegmentsContextValue>({
  variant: "pill",
  disabled: false,
  value: undefined,
  select: () => {},
});

// 指示器跟随按下的分段项，或 Tabs 中选中的标签，与 theme.css 的 segment-active 保持一致。
const activeSelector = '[aria-pressed="true"], [aria-selected="true"]';

function Indicator({ orientation, slot, className }: {
  orientation: "horizontal" | "vertical";
  slot: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const indicator = ref.current!;
    const track = indicator.parentElement!;
    let target: Element | null = null;

    function align() {
      if (!target || !target.getClientRects().length) {
        indicator.hidden = true;
        return;
      }

      const item = target.getBoundingClientRect();
      const bounds = track.getBoundingClientRect();
      // 换算为轨道内的坐标，使胶囊在容器滚动后仍与目标对齐。
      const x = item.left - bounds.left - track.clientLeft + track.scrollLeft;
      const y = item.top - bounds.top - track.clientTop + track.scrollTop;
      indicator.style.transform = `translate(${x}px, ${y}px)`;
      indicator.style.width = `${item.width}px`;
      indicator.style.height = `${item.height}px`;
      indicator.hidden = false;
    }

    const resize = new ResizeObserver(align);
    function syncTarget() {
      indicator.dataset.orientation = orientation;
      target = track.querySelector(activeSelector);
      resize.disconnect();
      resize.observe(track);
      // 相邻项的宽度或高度变化时，目标也可能只移动而不改变尺寸。
      for (const child of track.children) {
        if (child !== indicator) resize.observe(child);
      }
      if (target && target.parentElement !== track) resize.observe(target);
      align();
    }

    const changes = new MutationObserver((records) => {
      if (records.some((record) => record.target !== indicator)) syncTarget();
    });
    changes.observe(track, { subtree: true, childList: true, attributes: true, characterData: true });
    syncTarget();
    return () => {
      changes.disconnect();
      resize.disconnect();
    };
  }, [orientation]);

  return (
    <span
      data-slot={slot}
      ref={ref}
      aria-hidden="true"
      hidden
      className={cn(
        "pointer-events-none absolute top-0 left-0 z-0 rounded-pill bg-control shadow-xs dark:bg-control-border",
        "motion-safe:transition-[transform,width] motion-safe:data-[orientation=vertical]:transition-[transform,height]",
        "motion-safe:duration-normal motion-safe:ease-in-out motion-reduce:transition-none",
        className,
      )}
    />
  );
}

type SegmentsProps = Omit<ComponentProps<"div">, "defaultValue"> & {
  asChild?: boolean;
  variant?: GroupVariant;
  orientation?: "horizontal" | "vertical";
  /** 禁用整组分段控件，组内所有 Segment 均不可操作。 */
  disabled?: boolean;
  /** 受控模式下当前选中的分段值。 */
  value?: string;
  /** 非受控模式下初始选中的分段值。 */
  defaultValue?: string;
  onValueChange?: (value: string) => void;
};

function Segments({
  asChild, variant = "pill", orientation, disabled = false, value, defaultValue, onValueChange,
  className, children, ...props
}: SegmentsProps) {
  const Track = asChild ? Slot.Root : "div";
  const direction = orientation ?? props["aria-orientation"] ?? "horizontal";
  const indicatorSlot = (props as { "data-slot"?: string })["data-slot"] === "tabs-list" ? "tabs-indicator" : "indicator";
  const [uncontrolled, setUncontrolled] = useState(defaultValue);
  const current = value !== undefined ? value : uncontrolled;
  function select(next: string) {
    if (disabled || next === current) return;
    if (value === undefined) setUncontrolled(next);
    onValueChange?.(next);
  }
  return (
    <SegmentsContext.Provider value={{ variant, disabled, value: current, select }}>
      <Track data-slot="segments" {...props} data-variant={variant} data-orientation={direction}
        data-disabled={disabled ? "" : undefined}
        aria-disabled={disabled || props["aria-disabled"]}
        className={cn(
          "relative isolate inline-flex max-w-full items-stretch align-middle data-[orientation=vertical]:flex-col",
          appearances[variant].track, className,
        )}
      >
        <Indicator slot={indicatorSlot} orientation={direction}
          className={appearances[variant].indicator} />
        <Slot.Slottable>{children}</Slot.Slottable>
      </Track>
    </SegmentsContext.Provider>
  );
}

type SegmentProps = Omit<ComponentProps<"button">, "value"> & {
  asChild?: boolean;
  /** 分段值。传入后由 Segments 管理选中状态和 aria-pressed。 */
  value?: string;
};

function Segment({ asChild, value, disabled, className, onClick, ...props }: SegmentProps) {
  const Item = asChild ? Slot.Root : "button";
  const group = useContext(SegmentsContext);
  const managed = value !== undefined;
  const itemDisabled = group.disabled || disabled;
  return (
    <Item type="button" data-slot="segment" {...props}
      disabled={itemDisabled}
      aria-pressed={managed ? group.value === value : props["aria-pressed"]}
      onClick={(event) => {
        onClick?.(event);
        if (managed && !itemDisabled && !event.defaultPrevented) group.select(value);
      }}
      className={cn(
        "relative shrink-0 cursor-pointer whitespace-nowrap text-center font-sans text-muted-foreground",
        "segment-active:font-semibold forced-colors:segment-active:underline",
        "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-accent",
        "disabled:cursor-not-allowed disabled:text-field-disabled-foreground disabled:segment-active:text-field-disabled-foreground dark:disabled:opacity-60",
        appearances[group.variant].item, className,
      )}
    />
  );
}

export { Segments, Segment };
