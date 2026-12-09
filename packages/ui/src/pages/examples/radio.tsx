import { useState } from "react";
import { Radio } from "../../components/radio";
import { ExampleTable } from "./shared/example-table";
import { PropsTable, type PropRow } from "./shared/props-table";

const options = ["A", "B"] as const;

const radioProps: readonly PropRow[] = [
  {
    name: "name",
    type: "string",
    required: "否",
    description: "将同组互斥单选框关联为同一字段的表单名称",
  },
  {
    name: "value",
    type: "string",
    required: "否",
    description: "当前单选项代表的表单提交值",
  },
  {
    name: "checked",
    type: "boolean",
    required: "否",
    description: "受控模式下的选中状态",
  },
  {
    name: "defaultChecked",
    type: "boolean",
    required: "否",
    description: "非受控模式下的初始选中状态",
  },
  {
    name: "onChange",
    type: "ChangeEventHandler<HTMLInputElement>",
    required: "否",
    description: "选中该单选项时的回调",
  },
  {
    name: "disabled",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: <>禁用当前单选框（也可配合外层 <code>&lt;fieldset disabled&gt;</code> 整组禁用）</>,
  },
  {
    name: "required",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: "标记同组单选为必选",
  },
  {
    name: "aria-invalid",
    type: 'boolean | "true" | "false"',
    required: "否",
    description: "标记校验失败状态，触发错误边框样式",
  },
  {
    name: "aria-describedby",
    type: "string",
    required: "否",
    description: "关联错误提示或辅助说明元素的 ID",
  },
  {
    name: "className",
    type: "string",
    required: "否",
    description: "附加到单选框控件的样式类名",
  },
];

export function RadioExamples() {
  const [selected, setSelected] = useState("B");

  return (
    <section aria-labelledby="radio-title" className="mb-8">
      <h2 id="radio-title" className="text-lg">Radio 单选框</h2>
      <ExampleTable label="Radio 单选框" columns={["checked", { label: "disabled", values: ["false", "true"] }]}>
        {options.map((option) => {
          const checked = selected === option;
          return (
            <tr key={option}>
              <th scope="row"><code>{String(checked)}</code></th>
              <td>
                <Radio name="radio-example" value={option} aria-label={`选项 ${option}`}
                  checked={checked} onChange={() => setSelected(option)} />
              </td>
              <td><Radio aria-label={`选项 ${option}（禁用）`} checked={checked} disabled /></td>
            </tr>
          );
        })}
      </ExampleTable>
      <PropsTable
        label="Radio Props"
        rows={radioProps}
        note={<>其余原生 <code>&lt;input&gt;</code> 属性（不含 <code>type</code> 与 <code>children</code>）透传至单选框元素。</>}
      />
    </section>
  );
}
