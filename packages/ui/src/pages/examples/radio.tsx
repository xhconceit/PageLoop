import { useState } from "react";
import { Radio } from "../../components/radio";
import { ExampleTable } from "./shared/example-table";
import { optionCardStyles } from "./shared/option-card-styles";

const sortOptions = [
  { value: "name", label: "按名称" },
  { value: "modified", label: "按修改时间" },
  { value: "custom", label: "手动排序" },
];
const states = ["选项均可用（预览）", "部分选项禁用", "整组禁用"] as const;

function SortOptions({ state }: { state: (typeof states)[number] }) {
  const interactive = state === "部分选项禁用";
  const preview = state === "选项均可用（预览）";
  const [order, setOrder] = useState(interactive ? "" : "name");
  const missing = order === "";

  return (
    <div role={preview ? "img" : undefined} aria-label={preview ? "排序方式：已选按名称，按修改时间和手动排序未选。" : undefined}>
      <fieldset disabled={state === "整组禁用"} inert={preview} className="grid gap-2"
        aria-label={interactive ? "排序方式（必选）" : "排序方式"}>
        {sortOptions.map(({ value, label }) => {
          const disabled = interactive && value === "custom";
          return (
            <label key={value} className={optionCardStyles}>
              <Radio name={`sort-order-${state}`} value={value} disabled={disabled} required={interactive && !disabled}
                checked={order === value} onChange={(event) => setOrder(event.currentTarget.value)}
                aria-invalid={!disabled && missing} aria-describedby={!disabled && missing ? "sort-order-error" : undefined} />
              {label}
            </label>
          );
        })}
        {interactive && <p id="sort-order-error" className={missing ? "text-xs text-error" : "invisible text-xs"}>请选择排序方式。</p>}
      </fieldset>
    </div>
  );
}

export function RadioExamples() {
  return (
    <section aria-labelledby="radio-title" className="mb-8">
      <h2 id="radio-title" className="text-lg">Radio 单选框</h2>
      <ExampleTable label="Radio 单选框" className="[&_td]:align-top"
        columns={[{ label: "Radio.disabled", values: ["none (preview)", "some"] }, "fieldset.disabled"]}>
        <tr>{states.map((state) => <td key={state}><SortOptions state={state} /></td>)}</tr>
      </ExampleTable>
    </section>
  );
}
