import type { ComponentProps } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "../lib/utils";
import { Button } from "./button";

type PagerProps = Omit<ComponentProps<"nav">, "children"> & {
  page: number;
  total: number;
  onPageChange: (page: number) => void;
  unit?: "page" | "question";
};

const arrowStyles = "size-6 border-0 bg-control-border/65 button-enabled:hover:bg-control-border button-enabled:hover:text-foreground";

function Pager({ page, total, onPageChange, unit = "page", className, ...props }: PagerProps) {
  const count = Number.isSafeInteger(total) && total > 0 ? total : 0;
  const current = Math.min(count, Math.max(1, Number.isFinite(page) ? Math.trunc(page) : 1));
  const isQuestion = unit === "question";
  const noun = isQuestion ? "题" : "页";

  return (
    <nav
      aria-label={isQuestion ? "练习分页" : "教材分页"}
      {...props}
      data-slot="pager"
      className={cn("inline-flex items-center gap-2 align-middle font-sans text-xs font-normal text-foreground", className)}
    >
      <Button type="button" variant="tool" shape="circle" size="xs" className={arrowStyles}
        aria-label={`上一${noun}`} disabled={current <= 1} onClick={() => onPageChange(current - 1)}>
        <ChevronLeft aria-hidden="true" className="icon-line size-3.5 rtl:rotate-180" />
      </Button>
      <span role="status" aria-atomic="true" className="whitespace-nowrap tabular-nums">
        {count > 0 ? (
          <>
            {isQuestion && "第 "}
            <span className="inline-block text-end" style={{ minWidth: `${String(count).length}ch` }}>{current}</span>
            {` / ${count} ${noun}`}
          </>
        ) : (isQuestion ? "暂无题目" : "暂无页码")}
      </span>
      <Button type="button" variant="tool" shape="circle" size="xs" className={arrowStyles}
        aria-label={`下一${noun}`} disabled={current >= count} onClick={() => onPageChange(current + 1)}>
        <ChevronRight aria-hidden="true" className="icon-line size-3.5 rtl:rotate-180" />
      </Button>
    </nav>
  );
}

export { Pager };
