import type { ComponentProps } from "react";
import { cn } from "../lib/utils";
import { Button } from "./button";
import { Icon, type IconName } from "./icon";

type ExpanderSide = "left" | "right";

type ExpanderProps = Omit<ComponentProps<"div">, "children" | "role"> & {
  /** 被收起的一栏；`null` 表示两栏都显示。 */
  collapsed: ExpanderSide | null;
  onCollapsedChange: (collapsed: ExpanderSide | null) => void;
  /** 两栏元素的 id，传入后对应按钮通过 aria-controls 关联该栏。 */
  controls?: { left?: string; right?: string };
};

const sides: readonly {
  edge: ExpanderSide;
  collapse: { icon: IconName; label: string };
  restore: { icon: IconName; label: string };
}[] = [
  {
    edge: "left",
    collapse: { icon: "chevron-left", label: "向左收起" },
    restore: { icon: "chevron-right", label: "向右恢复双栏" },
  },
  {
    edge: "right",
    collapse: { icon: "chevron-right", label: "向右收起" },
    restore: { icon: "chevron-left", label: "向左恢复双栏" },
  },
];

function Expander({ collapsed, onCollapsedChange, controls, className, ...props }: ExpanderProps) {
  const centered = collapsed === null;
  const visibleSides = sides.filter(({ edge }) => centered || collapsed === edge);

  return (
    // biome-ignore lint/a11y/useSemanticElements: 分栏按钮组使用 WAI-ARIA group 角色，非表单 fieldset
    <div
      role="group"
      aria-label="分栏显隐控件"
      {...props}
      data-slot="expander"
      className={cn(
        "border-control-border inline-flex w-fit shrink-0 rounded-full border p-1",
        "bg-practice-surface shadow-xs",
        "ease-spring transition-[height] duration-420 motion-reduce:transition-none",
        centered ? "h-17.5" : "h-19",
        className,
      )}
    >
      <div
        className={cn(
          "ease-spring relative h-full transition-[width] duration-420 motion-reduce:transition-none",
          centered ? "w-4.5" : "w-7",
        )}
      >
        {visibleSides.map(({ edge, collapse, restore }) => {
          const { icon, label } = centered ? collapse : restore;
          const slotPosition =
            edge === "left"
              ? centered
                ? "top-0 bottom-[calc(50%+2px)]"
                : "top-0 bottom-0"
              : centered
                ? "top-[calc(50%+2px)] bottom-0"
                : "top-0 bottom-0";

          return (
            <Button
              key={edge}
              type="button"
              variant="tool"
              shape="pill"
              size="xs"
              className={cn(
                "absolute inset-x-0 h-auto w-full border-0 px-0 after:absolute after:-inset-x-1 after:inset-y-0",
                "ease-spring transition-[top,bottom,opacity,color,background-color,border-color] duration-420",
                "motion-reduce:transition-none motion-safe:starting:opacity-0",
                "not-disabled:not-aria-disabled:hover:bg-accent-soft not-disabled:not-aria-disabled:hover:text-brand-accent dark:not-disabled:not-aria-disabled:hover:bg-brand-accent/15",
                slotPosition,
              )}
              title={label}
              aria-label={label}
              aria-expanded={centered}
              aria-controls={controls?.[edge]}
              onClick={() => onCollapsedChange(centered ? edge : null)}
            >
              <Icon
                name={icon}
                size={centered ? "sm" : "md"}
                className="ease-spring transition-[width,height] duration-420 motion-reduce:transition-none"
              />
            </Button>
          );
        })}
      </div>
    </div>
  );
}

export { Expander, type ExpanderSide };
