import { createContext, useContext, type ComponentProps } from "react";
import { Slot } from "radix-ui";
import { cn } from "../lib/utils";
import { Indicator } from "./indicator";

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
const VariantContext = createContext<GroupVariant>("pill");

type SegmentsProps = ComponentProps<"div"> & {
  asChild?: boolean;
  variant?: GroupVariant;
  orientation?: "horizontal" | "vertical";
  activeSelector: string;
  indicatorSlot?: string;
};

function Segments({
  asChild, variant = "pill", orientation, activeSelector, indicatorSlot = "indicator",
  className, children, ...props
}: SegmentsProps) {
  const Track = asChild ? Slot.Root : "div";
  const direction = orientation ?? props["aria-orientation"] ?? "horizontal";
  return (
    <VariantContext.Provider value={variant}>
      <Track data-slot="segments" {...props} data-variant={variant} data-orientation={direction}
        className={cn(
          "relative isolate inline-flex max-w-full items-stretch align-middle data-[orientation=vertical]:flex-col",
          appearances[variant].track, className,
        )}
      >
        <Indicator data-slot={indicatorSlot} activeSelector={activeSelector} orientation={direction}
          className={appearances[variant].indicator} />
        <Slot.Slottable>{children}</Slot.Slottable>
      </Track>
    </VariantContext.Provider>
  );
}

function Segment({ asChild, className, ...props }: ComponentProps<"button"> & { asChild?: boolean }) {
  const Item = asChild ? Slot.Root : "button";
  const variant = useContext(VariantContext);
  return (
    <Item type="button" data-slot="segment" {...props}
      className={cn(
        "relative shrink-0 cursor-pointer whitespace-nowrap text-center font-sans text-muted-foreground",
        "segment-active:font-semibold forced-colors:segment-active:underline",
        "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-accent",
        "disabled:cursor-not-allowed disabled:text-field-disabled-foreground disabled:segment-active:text-field-disabled-foreground dark:disabled:opacity-60",
        appearances[variant].item, className,
      )}
    />
  );
}

export { Segments, Segment };
