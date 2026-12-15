import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import {
  type ComponentProps,
  createContext,
  type MouseEventHandler,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { isAriaDisabled, isSlotDisabled } from "../lib/disabled";
import type { SingleSelection } from "../lib/field-props";
import type { WithSlot } from "../lib/slot-props";
import { cn } from "../lib/utils";
import { Action, type NativeActionProps, type SlottedActionProps } from "./internal/action";

const trackVariants = cva(
  "relative isolate inline-flex max-w-full items-stretch overflow-x-auto overflow-y-hidden align-middle data-[orientation=vertical]:flex-col data-[orientation=vertical]:overflow-x-hidden data-[orientation=vertical]:overflow-y-auto",
  {
    variants: {
      variant: {
        solid: "bg-muted-foreground/15 dark:bg-practice-surface",
        outline: "border-control-border bg-practice-surface border",
        elevated:
          "border-control-border bg-background dark:bg-control border shadow-md dark:shadow-none",
      },
      size: {
        sm: "gap-0.5 p-0.75",
        md: "gap-1 p-0.75",
      },
      shape: {
        pill: "rounded-full data-[orientation=vertical]:rounded-md",
        rect: "rounded-md",
      },
    },
    defaultVariants: { variant: "solid", size: "md", shape: "pill" },
  },
);

const indicatorVariants = cva(
  [
    "pointer-events-none absolute top-0 left-0 z-0",
    "motion-safe:transition-[transform,width] motion-safe:data-[orientation=vertical]:transition-[transform,height]",
    "motion-safe:duration-210 motion-safe:ease-in-out motion-reduce:transition-none",
  ],
  {
    variants: {
      variant: {
        solid: "bg-control dark:bg-control-border shadow-xs",
        outline: "bg-control dark:bg-control-border shadow-xs",
        elevated: "bg-accent-soft shadow-none",
      },
      shape: {
        pill: "rounded-full",
        rect: "rounded-sm",
      },
    },
    defaultVariants: { variant: "solid", shape: "pill" },
  },
);

const accentItemStyles =
  "enabled:not-aria-disabled:hover:text-brand-accent aria-pressed:text-brand-accent aria-selected:text-brand-accent data-highlighted:text-brand-accent";

const segmentItemVariants = cva(
  [
    "text-muted-foreground relative inline-flex shrink-0 cursor-pointer items-center justify-center py-0 text-center font-sans whitespace-nowrap",
    "aria-pressed:font-semibold aria-selected:font-semibold data-highlighted:font-semibold",
    "forced-colors:aria-pressed:underline forced-colors:aria-selected:underline forced-colors:data-highlighted:underline",
    "focus-visible:outline-brand-accent focus-visible:outline-2 focus-visible:-outline-offset-2",
    "disabled:text-field-disabled-foreground disabled:cursor-not-allowed dark:disabled:opacity-60",
    "disabled:aria-pressed:text-field-disabled-foreground disabled:aria-selected:text-field-disabled-foreground disabled:data-highlighted:text-field-disabled-foreground",
    "aria-disabled:text-field-disabled-foreground aria-disabled:cursor-not-allowed dark:aria-disabled:opacity-60",
    "aria-disabled:aria-pressed:text-field-disabled-foreground aria-disabled:aria-selected:text-field-disabled-foreground aria-disabled:data-highlighted:text-field-disabled-foreground",
  ],
  {
    variants: {
      variant: {
        solid:
          "enabled:not-aria-disabled:hover:text-foreground aria-pressed:text-foreground aria-selected:text-foreground data-highlighted:text-foreground",
        outline: accentItemStyles,
        elevated: accentItemStyles,
      },
      size: {
        sm: "text-xxs h-5.5 px-2 font-medium",
        md: "h-6.5 px-3 text-xs font-medium",
      },
      shape: {
        pill: "rounded-full",
        rect: "rounded-sm",
      },
    },
    defaultVariants: { variant: "solid", size: "md", shape: "pill" },
  },
);

type TrackStyleProps = VariantProps<typeof trackVariants>;
type SegmentVariant = NonNullable<TrackStyleProps["variant"]>;
type SegmentSize = NonNullable<TrackStyleProps["size"]>;
type SegmentShape = NonNullable<TrackStyleProps["shape"]>;

type SegmentsContextValue = {
  variant: SegmentVariant;
  size: SegmentSize;
  shape: SegmentShape;
  disabled: boolean;
  value: string | undefined;
  select: (value: string) => void;
};
const SegmentsContext = createContext<SegmentsContextValue>({
  variant: "solid",
  size: "md",
  shape: "pill",
  disabled: false,
  value: undefined,
  select: () => {},
});

// 指示器只跟随按下的分段项或 Tabs 中选中的标签。
const activeSelector = '[aria-pressed="true"], [aria-selected="true"]';

function Indicator({
  orientation,
  slot,
  className,
}: {
  orientation: "horizontal" | "vertical";
  slot: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const current = ref.current;
    const parent = current?.parentElement;
    if (!current || !parent) {
      return;
    }
    const indicator = current;
    const track = parent;
    let target: Element | null = null;

    function align() {
      if (!target?.getClientRects().length) {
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
        if (child !== indicator) {
          resize.observe(child);
        }
      }
      if (target && target.parentElement !== track) {
        resize.observe(target);
      }
      align();
    }

    const changes = new MutationObserver((records) => {
      if (records.some((record) => record.target !== indicator)) {
        syncTarget();
      }
    });
    changes.observe(track, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    syncTarget();
    return () => {
      changes.disconnect();
      resize.disconnect();
    };
  }, [orientation]);

  return <span data-slot={slot} ref={ref} aria-hidden="true" hidden className={className} />;
}

type SegmentsProps = WithSlot<Omit<ComponentProps<"div">, "defaultValue">> &
  SingleSelection & {
    variant?: SegmentVariant | undefined;
    size?: SegmentSize | undefined;
    shape?: SegmentShape | undefined;
    orientation?: "horizontal" | "vertical" | undefined;
    /** 禁用整组分段控件，组内所有 Segment 均不可操作。 */
    disabled?: boolean | undefined;
    "data-slot"?: string;
  };

function Segments({
  asChild,
  variant = "solid",
  size = "md",
  shape = "pill",
  orientation,
  disabled: disabledProp,
  value,
  defaultValue,
  onValueChange,
  className,
  children,
  ...props
}: SegmentsProps) {
  const Track = asChild ? Slot.Root : "div";
  const disabled =
    disabledProp || isAriaDisabled(props["aria-disabled"]) || isSlotDisabled(asChild, children);
  const direction = orientation ?? props["aria-orientation"] ?? "horizontal";
  const indicatorSlot = props["data-slot"] === "tabs-list" ? "tabs-indicator" : "indicator";
  const [uncontrolled, setUncontrolled] = useState(defaultValue);
  const current = value !== undefined ? value : uncontrolled;
  function select(next: string) {
    if (disabled || next === current) {
      return;
    }
    if (value === undefined) {
      setUncontrolled(next);
    }
    onValueChange?.(next);
  }
  return (
    <SegmentsContext.Provider value={{ variant, size, shape, disabled, value: current, select }}>
      <Track
        data-slot="segments"
        {...props}
        data-variant={variant}
        data-size={size}
        data-shape={shape}
        data-orientation={direction}
        data-disabled={disabled ? "" : undefined}
        aria-disabled={disabled || props["aria-disabled"]}
        className={cn(trackVariants({ variant, size, shape }), className)}
      >
        <Indicator
          slot={indicatorSlot}
          orientation={direction}
          className={indicatorVariants({ variant, shape })}
        />
        <Slot.Slottable>{children}</Slot.Slottable>
      </Track>
    </SegmentsContext.Provider>
  );
}

type SegmentProps = (Omit<NativeActionProps, "value"> | SlottedActionProps) &
  ({ value: string; "aria-pressed"?: never } | { value?: never });

function Segment({ value, disabled, className, onClick, ...props }: SegmentProps) {
  const group = useContext(SegmentsContext);
  const managed = value !== undefined;
  const itemDisabled = group.disabled || disabled;
  const activate: MouseEventHandler<HTMLButtonElement> = (event) => {
    onClick?.(event);
    if (managed && !itemDisabled && !event.defaultPrevented) {
      group.select(value);
    }
  };
  return (
    <Action
      data-slot="segment"
      {...(props.asChild ? props : { type: "button", ...props })}
      disabled={itemDisabled}
      aria-pressed={managed ? group.value === value : props["aria-pressed"]}
      onClick={activate}
      className={cn(
        segmentItemVariants({ variant: group.variant, size: group.size, shape: group.shape }),
        className,
      )}
    />
  );
}

export { Segment, type SegmentProps, Segments, type SegmentsProps };
