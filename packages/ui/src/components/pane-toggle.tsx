import type { ComponentProps } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "../lib/utils";
import { Button } from "./button";

type SplitView = "both" | "reader" | "sidebar";

type PaneToggleProps = Omit<ComponentProps<"div">, "children" | "role"> & {
  view: SplitView;
  onViewChange: (view: SplitView) => void;
  readerId: string;
  sidebarId: string;
};

function PaneToggle({ view, onViewChange, readerId, sidebarId, className, ...props }: PaneToggleProps) {
  const panels = [
    { side: "reader", opposite: "sidebar", name: "原文", id: readerId, Arrow: ChevronLeft },
    { side: "sidebar", opposite: "reader", name: "右侧栏", id: sidebarId, Arrow: ChevronRight },
  ] as const;

  return (
    <div
      role="group"
      aria-label="分栏开关"
      {...props}
      data-slot="pane-toggle"
      className={cn(
        "inline-flex w-fit shrink-0 flex-col items-center gap-1 rounded-pill border border-control-border p-1",
        "bg-practice-surface shadow-xs",
        className,
      )}
    >
      {panels.map(({ side, opposite, name, id, Arrow }) => {
        const expanded = view !== opposite;
        const action = `${expanded ? "隐藏" : "显示"}${name}`;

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
            aria-controls={id}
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

export { PaneToggle, type SplitView };
