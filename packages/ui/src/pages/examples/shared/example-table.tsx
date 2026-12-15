import { type ReactNode, useId, useLayoutEffect, useRef, useState } from "react";
import { Button } from "../../../components/button";
import { Icon } from "../../../components/icon";

type ExampleColumn = string | { label: string; values: readonly string[] };

type ExampleTableProps = {
  label: string;
  columns: readonly ExampleColumn[];
  className?: string;
  samplesFirst?: boolean;
} & (
  | { children: ReactNode; groups?: never }
  | { groups: readonly { key: string; rows: ReactNode }[]; children?: never }
);

function TableFrame({ children }: { children: ReactNode }) {
  return (
    <div className="border-control-border mt-3 overflow-x-auto rounded-md border">{children}</div>
  );
}

function scrollEdge(view: HTMLElement) {
  if (view.scrollLeft <= 1) {
    return "left";
  }
  const remaining = view.scrollWidth - view.clientWidth - view.scrollLeft;
  return remaining <= 1 ? "right" : null;
}

function revealFocusedCell(view: HTMLElement) {
  const cell = view.querySelector("td:focus-within");
  if (!(cell instanceof HTMLTableCellElement)) {
    return;
  }
  const left = cell.offsetLeft - view.scrollLeft;
  if (left < 0 || left + cell.offsetWidth > view.clientWidth) {
    view.scrollLeft = cell.offsetLeft;
  }
}

// 分组对照表的首行先列出配置（th），每个实例（td）占一列。
function SampleColumns({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  const controls = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState<"left" | "right" | null>(null);

  useLayoutEffect(() => {
    const view = viewport.current;
    const bar = controls.current;
    if (!view || !bar) {
      return;
    }
    let compact = false;
    const resize = () => {
      const visible = bar.clientWidth > 0;
      // 仅在切换布局时重置起点。调整窗口时，已聚焦的实例比默认列优先。
      if (visible !== compact) {
        view.scrollLeft = visible ? (view.querySelector("td")?.offsetLeft ?? 0) : 0;
      }
      revealFocusedCell(view);
      compact = visible;
      setEdge(scrollEdge(view));
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(view);
    return () => observer.disconnect();
  }, []);

  function move(direction: "left" | "right") {
    const view = viewport.current;
    if (!view) {
      return;
    }
    const samples = view.querySelectorAll<HTMLTableCellElement>(
      "tbody:first-of-type tr:first-child td",
    );
    const stops = Array.from(samples, (cell) => cell.offsetLeft);
    view.scrollLeft =
      direction === "right"
        ? (stops.find((x) => x > view.scrollLeft + 1) ?? view.scrollWidth)
        : (stops.findLast((x) => x < view.scrollLeft - 1) ?? 0);
  }

  return (
    <div className="@container mt-3">
      <div ref={controls} className="mb-2 flex items-center gap-2 @md:hidden">
        <span className="text-muted-foreground mr-auto text-xs">左右滑动查看全部列</span>
        {(["left", "right"] as const).map((direction) => (
          <Button
            key={direction}
            type="button"
            variant="tool"
            size="sm"
            shape="circle"
            aria-label={`${direction === "left" ? "向左" : "向右"}浏览 ${label}`}
            aria-controls={id}
            aria-disabled={edge === direction}
            onClick={() => move(direction)}
          >
            <Icon name={`chevron-${direction}`} />
          </Button>
        ))}
      </div>
      <div
        ref={viewport}
        id={id}
        onScroll={(event) => setEdge(scrollEdge(event.currentTarget))}
        className="border-control-border overflow-x-auto rounded-md border"
      >
        {children}
      </div>
    </div>
  );
}

export function ExampleTable({
  label,
  columns,
  className = "",
  samplesFirst,
  children,
  groups,
}: ExampleTableProps) {
  const bodies = groups ?? [{ key: "examples", rows: children }];
  const columnGroups = columns.filter((column) => typeof column !== "string");
  const hasColumnGroups = columnGroups.length > 0;
  const Frame = samplesFirst ? SampleColumns : TableFrame;
  return (
    <Frame label={label}>
      <table aria-label={label} className={`w-full text-left text-xs ${className}`}>
        {hasColumnGroups &&
          columns.map((column) =>
            typeof column === "string" ? (
              <colgroup key={column} span={1} />
            ) : (
              <colgroup key={column.label} span={column.values.length} />
            ),
          )}
        <thead className="bg-practice-surface text-muted-foreground [&_th]:px-3 [&_th]:py-2 [&_th]:whitespace-nowrap">
          <tr>
            {columns.map((column) =>
              typeof column === "string" ? (
                <th key={column} scope="col" rowSpan={hasColumnGroups ? 2 : undefined}>
                  {column}
                </th>
              ) : (
                <th
                  key={column.label}
                  scope="colgroup"
                  colSpan={column.values.length}
                  className="border-control-border border-b text-center"
                >
                  {column.label}
                </th>
              ),
            )}
          </tr>
          {hasColumnGroups && (
            <tr>
              {columnGroups.flatMap(({ label: groupLabel, values }) =>
                values.map((value) => (
                  <th key={`${groupLabel}:${value}`} scope="col">
                    {value}
                  </th>
                )),
              )}
            </tr>
          )}
        </thead>
        {bodies.map(({ key, rows }) => (
          <tbody
            key={key}
            className="divide-control-border border-control-border divide-y [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2 [&_th]:font-medium [&+tbody]:border-t"
          >
            {rows}
          </tbody>
        ))}
      </table>
    </Frame>
  );
}
