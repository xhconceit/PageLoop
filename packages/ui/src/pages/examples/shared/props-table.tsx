import type { ReactNode } from "react";
import { ExampleTable } from "./example-table";

export type PropRow = {
  name: string;
  type: string;
  required: string;
  defaultValue?: ReactNode;
  description: ReactNode;
};

type PropsGroup = {
  key: string;
  rows: readonly PropRow[];
};

type PropsTableProps = {
  label: string;
  note?: ReactNode;
} & (
  | { rows: readonly PropRow[]; groups?: never }
  | { groups: readonly PropsGroup[]; rows?: never }
);

const columns = ["Prop", "类型", "必填", "默认值", "说明"] as const;

// 复合组件按子组件分组，每组首行显示组件名，Prop 列只写 prop 名。
function renderPropRows(rows: readonly PropRow[], group?: string) {
  const propRows = rows.map(({ name, type, required, defaultValue, description }) => (
    <tr key={name}>
      <th scope="row" className="align-top whitespace-nowrap">
        <code>{name}</code>
      </th>
      <td className="min-w-36 align-top font-normal wrap-anywhere">
        <code>{type}</code>
      </td>
      <td
        className={`align-top font-normal whitespace-nowrap ${required === "否" ? "text-muted-foreground" : "text-foreground"}`}
      >
        {required}
      </td>
      <td className="text-muted-foreground min-w-20 align-top font-normal">
        {defaultValue ?? "—"}
      </td>
      <td className="min-w-52 align-top font-normal">{description}</td>
    </tr>
  ));
  if (!group) {
    return propRows;
  }
  return [
    <tr key={`group:${group}`} className="bg-practice-surface/60">
      <th scope="rowgroup" colSpan={columns.length} className="text-foreground">
        <code>{group}</code>
      </th>
    </tr>,
    ...propRows,
  ];
}

export function PropsTable({ label, note, rows, groups }: PropsTableProps) {
  return (
    <>
      <h3 className="mt-4 text-xs font-semibold">Props</h3>
      {groups ? (
        <ExampleTable
          label={label}
          columns={columns}
          groups={groups.map(({ key, rows: groupRows }) => ({
            key,
            rows: renderPropRows(groupRows, key),
          }))}
        />
      ) : (
        <ExampleTable label={label} columns={columns}>
          {renderPropRows(rows)}
        </ExampleTable>
      )}
      {note ? <p className="text-muted-foreground mt-2 text-xs font-normal">{note}</p> : null}
    </>
  );
}
