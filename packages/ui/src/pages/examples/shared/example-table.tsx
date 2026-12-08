import type { ReactNode } from "react";

type ExampleTableProps = {
  label: string;
  columns: readonly string[];
  className?: string;
} & (
  | { children: ReactNode; groups?: never }
  | { groups: readonly { key: string; rows: ReactNode }[]; children?: never }
);

export function ExampleTable({ label, columns, className = "", children, groups }: ExampleTableProps) {
  const bodies = groups ?? [{ key: "examples", rows: children }];
  return (
    <div className="mt-3 overflow-x-auto rounded-md border border-control-border">
      <table aria-label={label} className={`w-full text-left text-xs ${className}`}>
        <thead className="bg-practice-surface text-muted-foreground">
          <tr>{columns.map((column) => <th key={column} scope="col" className="whitespace-nowrap px-3 py-2">{column}</th>)}</tr>
        </thead>
        {bodies.map(({ key, rows }) => (
          <tbody key={key} className="divide-y divide-control-border border-control-border [&+tbody]:border-t [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2 [&_th]:font-medium">
            {rows}
          </tbody>
        ))}
      </table>
    </div>
  );
}
