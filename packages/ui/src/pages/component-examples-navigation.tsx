import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "../components/button";
import { Icon } from "../components/icon";
import { focusOnHide } from "../lib/focus-on-hide";

export const componentCategories = ["导航", "反馈", "信息展示", "表单", "操作"] as const;

type ComponentExampleLink = {
  id: string;
  name: string;
  label: string;
  category: (typeof componentCategories)[number];
};

function useCurrentHeading(entries: readonly ComponentExampleLink[]) {
  const [currentId, setCurrentId] = useState(entries[0]?.id);
  useEffect(() => {
    const headings = entries
      .map(({ id }) => document.getElementById(id))
      .filter((el) => el !== null);
    const first = headings[0];
    if (!first) {
      return;
    }
    const firstHeading = first;
    let frame = 0;
    let margin = 0;
    let aligned: HTMLElement | undefined;
    function updateCurrent() {
      frame = 0;
      const nextMargin = parseFloat(getComputedStyle(firstHeading).scrollMarginTop);
      // 仅在窄屏目录出现或收起时重新对齐原锚点，保留手动浏览示例中段的位置。
      if (margin !== nextMargin && aligned) {
        aligned.scrollIntoView();
      }
      margin = nextMargin;
      const current = headings.findLast(
        (heading) => heading.getBoundingClientRect().top <= margin + 1,
      );
      aligned =
        current && Math.abs(current.getBoundingClientRect().top - margin) <= 1
          ? current
          : undefined;
      setCurrentId((current ?? firstHeading).id);
    }
    function scheduleUpdate() {
      if (!frame) {
        frame = requestAnimationFrame(updateCurrent);
      }
    }
    updateCurrent();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, [entries]);

  return currentId;
}

export function ComponentExamplesNavigation({
  entries,
}: {
  entries: readonly ComponentExampleLink[];
}) {
  const [open, setOpen] = useState(false);
  const currentId = useCurrentHeading(entries);
  const toggle = useRef<HTMLButtonElement>(null);
  const links = useRef<HTMLDivElement>(null);
  const anchors = useRef(new Map<string, HTMLAnchorElement>());

  useLayoutEffect(() => {
    const list = links.current;
    const link = currentId && anchors.current.get(currentId);
    if (!list || !link) {
      return;
    }
    const reveal = () => {
      if (!list.clientHeight) {
        return;
      }
      // 浏览目录时优先保留键盘焦点，只滚动目录本身，不移动正文。
      const focused = list.ownerDocument.activeElement;
      const bounds = list.getBoundingClientRect();
      const item = (focused && list.contains(focused) ? focused : link).getBoundingClientRect();
      if (item.top < bounds.top || item.bottom > bounds.bottom) {
        list.scrollTop += item.top - bounds.top - (bounds.height - item.height) / 2;
      }
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(list);
    return () => observer.disconnect();
  }, [currentId]);

  return (
    <nav
      aria-label="组件目录"
      className="border-control-border bg-background sticky top-0 z-10 w-full self-start border-b py-1.5 md:top-4 md:flex md:max-h-[calc(100dvh-2rem)] md:w-56 md:shrink-0 md:flex-col md:border-r md:border-b-0 md:py-0 md:pr-3 lg:w-68"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
        }
      }}
      onKeyDown={(event) => {
        if (
          open &&
          event.key === "Escape" &&
          !event.defaultPrevented &&
          !event.nativeEvent.isComposing &&
          toggle.current?.getClientRects().length
        ) {
          event.preventDefault();
          setOpen(false);
          toggle.current.focus();
        }
      }}
    >
      <p className="text-muted-foreground mb-2 hidden px-3 text-xs font-semibold md:block">
        组件目录
      </p>
      <Button
        ref={toggle}
        type="button"
        variant="secondary"
        size="sm"
        className="gap-2 md:hidden"
        aria-expanded={open}
        aria-controls="component-examples-links"
        onBlur={(event) =>
          focusOnHide(event, currentId ? anchors.current.get(currentId) : undefined)
        }
        onClick={() => setOpen(!open)}
      >
        组件目录 <Icon name="chevron-down" className={open ? "rotate-180" : undefined} />
      </Button>
      <div
        ref={links}
        id="component-examples-links"
        className={`${open ? "block" : "hidden"} border-control-border bg-background absolute inset-x-0 top-full max-h-[60dvh] space-y-3 overflow-y-auto rounded-md border p-2 shadow-md md:static md:block md:max-h-none md:rounded-none md:border-0 md:p-0 md:pb-3 md:shadow-none`}
      >
        {componentCategories.map((category) => (
          <div key={category}>
            <h2 id={`component-category-${category}`} className="px-3 py-1 text-xs font-semibold">
              {category}
            </h2>
            <ul aria-labelledby={`component-category-${category}`}>
              {entries
                .filter((entry) => entry.category === category)
                .map(({ id, name, label }) => (
                  <li key={id}>
                    <a
                      ref={(node) => {
                        if (node) {
                          const list = anchors.current;
                          list.set(id, node);
                          return () => {
                            list.delete(id);
                          };
                        }
                      }}
                      href={`#${id}`}
                      aria-current={currentId === id ? "location" : undefined}
                      onBlur={(event) => focusOnHide(event, toggle.current)}
                      onClick={() => setOpen(false)}
                      className="text-muted-foreground hover:bg-practice-surface hover:text-foreground focus-visible:outline-brand-accent aria-[current=location]:bg-accent-soft aria-[current=location]:text-brand-accent flex flex-wrap items-baseline gap-x-2 rounded-sm px-3 py-1.5 text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 aria-[current=location]:font-semibold"
                    >
                      <span>{name}</span> <span className="text-xs">{label}</span>
                    </a>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );
}
