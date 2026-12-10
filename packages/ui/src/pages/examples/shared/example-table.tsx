import type { ReactNode } from "react";

type ExampleColumn = string | { label: string; values: readonly string[] };

type ExampleTableProps = {
  label: string;
  columns: readonly ExampleColumn[];
  className?: string;
} & (
  | { children: ReactNode; groups?: never }
  | { groups: readonly { key: string; rows: ReactNode }[]; children?: never }
);

export function ExampleTable({
  label,
  columns,
  className = "",
  children,
  groups,
}: ExampleTableProps) {
  const bodies = groups ?? [{ key: "examples", rows: children }];
  const columnGroups = columns.filter((column) => typeof column !== "string");
  const hasColumnGroups = columnGroups.length > 0;
  return (
    <div className="border-control-border mt-3 overflow-x-auto rounded-md border">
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
    </div>
  );
}
