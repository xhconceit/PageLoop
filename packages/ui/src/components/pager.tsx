import { type ComponentProps, type FocusEvent, useRef } from "react";
import { isAriaDisabled } from "../lib/disabled";
import { cn } from "../lib/utils";
import { Button } from "./button";
import { Icon } from "./icon";
import { usePressRepeat } from "./internal/use-press-repeat";

type PagerProps = Omit<ComponentProps<"nav">, "children"> & {
  page: number;
  total: number;
  onPageChange: (page: number) => void;
  repeatOnHold?: boolean;
  labels?: {
    previous?: string;
    next?: string;
    empty?: string;
    status?: (page: number, total: number) => string;
  };
};

const arrowStyles =
  "size-6 border-0 bg-control-border/65 not-disabled:not-aria-disabled:hover:bg-control-border not-disabled:not-aria-disabled:hover:text-foreground";

function defaultStatus(page: number, total: number) {
  return `${page} / ${total} 页`;
}

function Pager({
  page,
  total,
  onPageChange,
  repeatOnHold = false,
  labels = {},
  className,
  ...props
}: PagerProps) {
  const disabled = isAriaDisabled(props["aria-disabled"]);
  const count = Number.isSafeInteger(total) && total > 0 ? total : 0;
  const current = Math.min(count, Math.max(1, Number.isFinite(page) ? Math.trunc(page) : 1));
  const {
    previous = "上一页",
    next = "下一页",
    empty = "暂无页码",
    status = defaultStatus,
  } = labels;
  const statusText = count > 0 ? status(current, count) : empty;
  const readout = useRef<HTMLSpanElement>(null);
  const repeat = repeatOnHold && !disabled;
  const backward = usePressRepeat(repeat && current > 1, () => onPageChange(current - 1));
  const forward = usePressRepeat(repeat && current < count, () => onPageChange(current + 1));
  const arrowClass = cn(arrowStyles, repeatOnHold && "touch-none select-none");

  function retainFocus(event: FocusEvent<HTMLButtonElement>) {
    // 到达边界时原生 disabled 会让焦点落到页面。停在读数，避免长按回车反向翻页。
    if (event.currentTarget.disabled && event.relatedTarget === null) {
      readout.current?.focus({ preventScroll: true });
    }
  }

  return (
    <nav
      aria-label="分页"
      {...props}
      data-slot="pager"
      className={cn(
        "text-foreground inline-flex items-center gap-2 align-middle font-sans text-xs font-normal",
        className,
      )}
    >
      <Button
        type="button"
        variant="tool"
        shape="circle"
        size="xs"
        className={arrowClass}
        aria-label={previous}
        title={repeatOnHold ? `${previous}（按住连续翻页）` : undefined}
        aria-disabled={disabled || undefined}
        disabled={current <= 1}
        {...backward}
        onBlur={(event) => {
          backward.onBlur();
          retainFocus(event);
        }}
      >
        <Icon name="chevron-left" size="sm" className="rtl:rotate-180" />
      </Button>
      <span
        data-slot="pager-status"
        className="inline-grid text-end whitespace-nowrap tabular-nums"
      >
        {/* 按末页读数预留宽度，翻到两位数时按钮仍在原位。 */}
        {count > 0 && (
          <span aria-hidden="true" className="invisible col-start-1 row-start-1">
            {status(count, count)}
          </span>
        )}
        <span
          ref={readout}
          role="status"
          aria-atomic="true"
          tabIndex={-1}
          className="focus-visible:outline-brand-accent col-start-1 row-start-1 rounded-xs focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {statusText}
        </span>
      </span>
      <Button
        type="button"
        variant="tool"
        shape="circle"
        size="xs"
        className={arrowClass}
        aria-label={next}
        title={repeatOnHold ? `${next}（按住连续翻页）` : undefined}
        aria-disabled={disabled || undefined}
        disabled={current >= count}
        {...forward}
        onBlur={(event) => {
          forward.onBlur();
          retainFocus(event);
        }}
      >
        <Icon name="chevron-right" size="sm" className="rtl:rotate-180" />
      </Button>
    </nav>
  );
}

export { Pager };
