import type { ComponentProps } from "react";
import { isAriaDisabled } from "../lib/disabled";
import { cn } from "../lib/utils";
import { Button } from "./button";
import { Icon } from "./icon";

type PagerProps = Omit<ComponentProps<"nav">, "children"> & {
  page: number;
  total: number;
  onPageChange: (page: number) => void;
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

function Pager({ page, total, onPageChange, labels = {}, className, ...props }: PagerProps) {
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
        className={arrowStyles}
        aria-label={previous}
        aria-disabled={disabled || undefined}
        disabled={current <= 1}
        onClick={() => onPageChange(current - 1)}
      >
        <Icon name="chevron-left" size="sm" className="rtl:rotate-180" />
      </Button>
      <span className="inline-grid text-end whitespace-nowrap tabular-nums">
        {/* 按末页读数预留宽度，翻到两位数时按钮仍在原位。 */}
        {count > 0 && (
          <span aria-hidden="true" className="invisible col-start-1 row-start-1">
            {status(count, count)}
          </span>
        )}
        <span role="status" aria-atomic="true" className="col-start-1 row-start-1">
          {statusText}
        </span>
      </span>
      <Button
        type="button"
        variant="tool"
        shape="circle"
        size="xs"
        className={arrowStyles}
        aria-label={next}
        aria-disabled={disabled || undefined}
        disabled={current >= count}
        onClick={() => onPageChange(current + 1)}
      >
        <Icon name="chevron-right" size="sm" className="rtl:rotate-180" />
      </Button>
    </nav>
  );
}

export { Pager };
