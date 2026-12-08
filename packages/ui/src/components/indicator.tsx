import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from "react";
import { cn } from "../lib/utils";

type IndicatorProps = Omit<ComponentPropsWithoutRef<"span">, "children" | "hidden"> & {
  /** 在滑块的定位容器中，匹配当前选中项的选择器。 */
  activeSelector: string;
  /** 跟随选项排列方向调整动效。缺省时读取父容器的 aria-orientation，默认横排。 */
  orientation?: "horizontal" | "vertical";
};

function Indicator({ activeSelector, orientation, className, ...props }: IndicatorProps) {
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
      indicator.dataset.orientation = orientation ?? (track.getAttribute("aria-orientation") === "vertical" ? "vertical" : "horizontal");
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
  }, [activeSelector, orientation]);

  return (
    <span
      data-slot="indicator" {...props} ref={ref} aria-hidden="true" hidden
      className={cn(
        "pointer-events-none absolute top-0 left-0 z-0 rounded-pill bg-control shadow-xs dark:bg-control-border",
        "motion-safe:transition-[transform,width] motion-safe:data-[orientation=vertical]:transition-[transform,height]",
        "motion-safe:duration-normal motion-safe:ease-in-out motion-reduce:transition-none",
        className,
      )}
    />
  );
}

export { Indicator };
