import { useState } from "react";
import { Select } from "../../components/select";
import { ExampleTable } from "./shared/example-table";
import { propValueCells } from "./shared/prop-value-cells";

const selectModes = [
  { label: "下拉单选", multiple: false, size: 1 },
  { label: "可见单选列表", multiple: false, size: 3 },
  { label: "可见多选列表", multiple: true, size: 3 },
] as const;
const modeProps = ["multiple", "size"] as const;
const modeCells = propValueCells(selectModes, modeProps);

const states = ["全部可选", "部分选项禁用", "全部选项禁用", "控件禁用"] as const;
const colors = [
  { value: "red", label: "红色" },
  { value: "green", label: "绿色" },
  { value: "blue", label: "蓝色" },
];

function colorOptions(state: (typeof states)[number]) {
  return colors.map(({ value, label }) => (
    <option key={value} value={value} disabled={state === "全部选项禁用" || (state === "部分选项禁用" && value === "blue")}>
      {label}
    </option>
  ));
}

function RequiredColorSelect({ multiple, size }: { multiple: boolean; size: number }) {
  const [color, setColor] = useState("red");
  const missing = color === "";

  return (
    <>
      <label htmlFor="select-dropdown-required" className="mb-1 block">颜色（必选）</label>
      <Select id="select-dropdown-required" multiple={multiple} size={size} required value={color}
        onChange={(event) => setColor(event.currentTarget.value)}
        aria-invalid={missing} aria-describedby={missing ? "select-dropdown-required-error" : undefined}>
        <option value="">选择颜色</option>
        {colorOptions("全部可选")}
      </Select>
      <p id="select-dropdown-required-error" className={missing ? "mt-1 text-error" : "invisible mt-1"}>
        请选择颜色。
      </p>
    </>
  );
}

export function SelectExamples() {
  return (
    <section aria-labelledby="select-title" className="mb-8">
      <h2 id="select-title" className="text-lg">Select 下拉选择器</h2>
      <ExampleTable label="Select 下拉选择器"
        columns={[...modeProps, { label: "option.disabled", values: ["none", "some", "all"] }, "Select.disabled"]}
        className="[&_td]:min-w-40 [&_th]:whitespace-nowrap">
        {selectModes.map(({ label, multiple, size }, index) => (
          <tr key={label}>
            {modeCells[index]}
            {states.map((state) => (
              <td key={state}>
                {size === 1 && state === "全部可选" ? <RequiredColorSelect multiple={multiple} size={size} /> : (
                  <Select multiple={multiple} size={size} disabled={state === "控件禁用"}
                    defaultValue={multiple ? ["red", "green"] : "red"} aria-label={`${label}颜色（${state}）`}>
                    {colorOptions(state)}
                  </Select>
                )}
              </td>
            ))}
          </tr>
        ))}
      </ExampleTable>
    </section>
  );
}
