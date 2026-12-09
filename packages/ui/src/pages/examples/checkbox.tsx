import { useState } from "react";
import { Checkbox } from "../../components/checkbox";
import { ExampleTable } from "./shared/example-table";

const columns = [
  { value: "name", label: "名称" },
  { value: "modified", label: "修改时间" },
  { value: "size", label: "大小" },
];
const states = ["选项均可用（预览）", "部分选项禁用", "整组禁用"] as const;

function ColumnOptions({ state }: { state: (typeof states)[number] }) {
  const [selected, setSelected] = useState(["name"]);
  const interactive = state === "部分选项禁用";
  const preview = state === "选项均可用（预览）";
  const available = interactive ? columns.filter(({ value }) => value !== "size") : columns;
  const allSelected = selected.length === available.length;
  const missing = selected.length === 0;

  return (
    <div role={preview ? "img" : undefined} aria-label={preview ? "显示列：部分选中。名称已选，修改时间和大小未选。" : undefined}>
      <fieldset disabled={state === "整组禁用"} inert={preview} className="grid gap-2"
        aria-label={interactive ? "显示列（至少选一项）" : "显示列"}
        aria-invalid={missing} aria-describedby={missing ? "visible-columns-error" : undefined}>
        <label className="flex items-center gap-2">
          <Checkbox checked={allSelected} indeterminate={!missing && !allSelected}
            onChange={(event) => setSelected(event.currentTarget.checked ? available.map(({ value }) => value) : [])} />
          全选可用列
        </label>
        {columns.map(({ value, label }) => {
          const disabled = interactive && value === "size";
          return (
            <label key={value} className="flex items-center gap-2">
              <Checkbox name="visible-columns" value={value} checked={selected.includes(value)} disabled={disabled}
                aria-invalid={!disabled && missing} aria-describedby={!disabled && missing ? "visible-columns-error" : undefined}
                onChange={() => setSelected((current) => current.includes(value)
                  ? current.filter((item) => item !== value) : [...current, value])} />
              {label}
            </label>
          );
        })}
        {interactive && <p id="visible-columns-error" className={missing ? "text-xs text-error" : "invisible text-xs"}>请至少选择一列。</p>}
      </fieldset>
    </div>
  );
}

export function CheckboxExamples() {
  return (
    <section aria-labelledby="checkbox-title" className="mb-8">
      <h2 id="checkbox-title" className="text-lg">Checkbox 多选框</h2>
      <ExampleTable label="Checkbox 多选框" className="[&_td]:align-top"
        columns={[{ label: "Checkbox.disabled", values: ["none (preview)", "some"] }, "fieldset.disabled"]}>
        <tr>{states.map((state) => <td key={state}><ColumnOptions state={state} /></td>)}</tr>
      </ExampleTable>
    </section>
  );
}
