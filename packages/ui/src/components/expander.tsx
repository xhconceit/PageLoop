import type { ComponentProps } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "../lib/utils";
import { Button } from "./button";

type SplitView = "both" | "first" | "second";

type Pane = { id?: string; label: string };

type ExpanderProps = Omit<ComponentProps<"div">, "children" | "role"> & {
  view: SplitView;
  onViewChange: (view: SplitView) => void;
  firstPane: Pane;
  secondPane: Pane;
};

function Expander({ view, onViewChange, firstPane, secondPane, className, ...props }: ExpanderProps) {
  const panels = [
    { side: "first", opposite: "second", pane: firstPane, Arrow: ChevronLeft },
    { side: "second", opposite: "first", pane: secondPane, Arrow: ChevronRight },
  ] as const;

  return (
    <div
      role="group"
      aria-label="分栏显隐控件"
      {...props}
      data-slot="expander"
      className={cn(
        "inline-flex w-fit shrink-0 flex-col items-center gap-1 rounded-pill border border-control-border p-1",
        "bg-practice-surface shadow-xs",
        className,
      )}
    >
      {panels.map(({ side, opposite, pane, Arrow }) => {
        const expanded = view !== opposite;
        const action = `${expanded ? "隐藏" : "显示"}${pane.label}`;

        return (
          <Button
            key={side}
            type="button"
            variant="tool"
            shape="pill"
            size="xs"
            className={cn(
              "relative h-7 w-4.5 border-0 px-0 after:absolute after:inset-y-0 after:-inset-x-1",
              "button-enabled:hover:bg-accent-soft button-enabled:hover:text-brand-accent dark:button-enabled:hover:bg-brand-accent/15",
            )}
            title={action}
            aria-label={action}
            aria-controls={pane.id}
            aria-expanded={expanded}
            disabled={view === side}
            onClick={() => onViewChange(expanded ? opposite : "both")}
          >
            <Arrow aria-hidden="true" className={cn(
              "icon-line size-3.5 transition-transform duration-normal ease-layout motion-reduce:transition-none",
              !expanded && "rotate-180",
            )} />
          </Button>
        );
      })}
    </div>
  );
}

export { Expander, type SplitView };
