import type { ComponentProps } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "../lib/utils";
import { Button } from "./button";

type ExpanderSide = "left" | "right";

type ExpanderProps = Omit<ComponentProps<"div">, "children" | "role"> & {
  /** 被收起的一栏；`null` 表示两栏都显示。 */
  collapsed: ExpanderSide | null;
  onCollapsedChange: (collapsed: ExpanderSide | null) => void;
  /** 两栏元素的 id，传入后对应按钮通过 aria-controls 关联该栏。 */
  controls?: { left?: string; right?: string };
};

const sides = [
  {
    edge: "left",
    collapse: { Arrow: ChevronLeft, label: "向左收起" },
    restore: { Arrow: ChevronRight, label: "向右恢复双栏" },
  },
  {
    edge: "right",
    collapse: { Arrow: ChevronRight, label: "向右收起" },
    restore: { Arrow: ChevronLeft, label: "向左恢复双栏" },
  },
] as const;

function Expander({ collapsed, onCollapsedChange, controls, className, ...props }: ExpanderProps) {
  const centered = collapsed === null;
  const visibleSides = sides.filter(({ edge }) => centered || collapsed === edge);

  return (
    <div
      role="group"
      aria-label="分栏显隐控件"
      {...props}
      data-slot="expander"
      className={cn(
        "inline-flex w-fit shrink-0 rounded-pill border border-control-border p-1",
        "bg-practice-surface shadow-xs",
        "transition-[height] duration-spring ease-spring motion-reduce:transition-none",
        centered ? "h-17.5" : "h-19",
        className,
      )}
    >
      <div
        className={cn(
          "relative h-full transition-[width] duration-spring ease-spring motion-reduce:transition-none",
          centered ? "w-4.5" : "w-7",
        )}
      >
        {visibleSides.map(({ edge, collapse, restore }) => {
          const { Arrow, label } = centered ? collapse : restore;
          const slotPosition = edge === "left"
            ? centered ? "top-0 bottom-[calc(50%+2px)]" : "top-0 bottom-0"
            : centered ? "top-[calc(50%+2px)] bottom-0" : "top-0 bottom-0";

          return (
            <Button
              key={edge}
              type="button"
              variant="tool"
              shape="pill"
              size="xs"
              className={cn(
                "absolute inset-x-0 h-auto w-full border-0 px-0 after:absolute after:inset-y-0 after:-inset-x-1",
                "transition-[top,bottom,opacity,color,background-color,border-color] duration-spring ease-spring",
                "motion-safe:starting:opacity-0 motion-reduce:transition-none",
                "button-enabled:hover:bg-accent-soft button-enabled:hover:text-brand-accent dark:button-enabled:hover:bg-brand-accent/15",
                slotPosition,
              )}
              title={label}
              aria-label={label}
              aria-expanded={centered}
              aria-controls={controls?.[edge]}
              onClick={() => onCollapsedChange(centered ? edge : null)}
            >
              <Arrow
                aria-hidden="true"
                className={cn(
                  "icon-line transition-[width,height] duration-spring ease-spring motion-reduce:transition-none",
                  centered ? "size-3.5" : "size-4",
                )}
              />
            </Button>
          );
        })}
      </div>
    </div>
  );
}

export { Expander, type ExpanderSide };
