import { useState } from "react";
import { Checkbox } from "../../components/checkbox";
import { ExampleTable } from "./shared/example-table";
import { propValueCells } from "./shared/prop-value-cells";
import { PropsTable, type PropRow } from "./shared/props-table";

const stateProps = ["checked", "indeterminate"] as const;
const initialStates = [
  { checked: false, indeterminate: false },
  { checked: false, indeterminate: true },
  { checked: true, indeterminate: false },
  { checked: true, indeterminate: true },
];

const checkboxProps: readonly PropRow[] = [
  {
    name: "indeterminate",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: <>控制部分选中横线状态（同步原生 DOM <code>indeterminate</code> 属性，常用于全选框）</>,
  },
  {
    name: "checked",
    type: "boolean",
    required: "否",
    description: "受控模式下是否勾选",
  },
  {
    name: "defaultChecked",
    type: "boolean",
    required: "否",
    description: "非受控模式下初始是否勾选",
  },
  {
    name: "onChange",
    type: "ChangeEventHandler<HTMLInputElement>",
    required: "否",
    description: "勾选状态变化时的回调",
  },
  {
    name: "disabled",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: <>禁用当前多选框（也可配合外层 <code>&lt;fieldset disabled&gt;</code> 整组禁用）</>,
  },
  {
    name: "name",
    type: "string",
    required: "否",
    description: "表单提交时同组多选项共用的字段名",
  },
  {
    name: "value",
    type: "string",
    required: "否",
    description: "表单提交时该选项对应的值",
  },
  {
    name: "required",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: "原生必填校验标记",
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
    name: "ref",
    type: "Ref<HTMLInputElement>",
    required: "否",
    description: <>获取底层 <code>&lt;input type="checkbox"&gt;</code> 元素引用</>,
  },
  {
    name: "className",
    type: "string",
    required: "否",
    description: "附加到多选框控件的样式类名",
  },
];

export function CheckboxExamples() {
  const [states, setStates] = useState(initialStates);
  const valueCells = propValueCells(states, stateProps);

  function setChecked(row: number, checked: boolean) {
    setStates((current) => current.map((state, index) =>
      index === row ? { checked, indeterminate: false } : state));
  }

  return (
    <section aria-labelledby="checkbox-title" className="mb-8">
      <h2 id="checkbox-title" className="text-lg">Checkbox 多选框</h2>
      <ExampleTable label="Checkbox 多选框"
        columns={[...stateProps, { label: "disabled", values: ["false", "true"] }]}>
        {states.map((state, index) => (
          <tr key={index}>
            {valueCells[index]}
            <td>
              <Checkbox {...state} aria-label={`多选框示例 ${index + 1}`}
                onChange={(event) => setChecked(index, event.currentTarget.checked)} />
            </td>
            <td><Checkbox {...state} disabled aria-label={`多选框示例 ${index + 1}（禁用）`} /></td>
          </tr>
        ))}
      </ExampleTable>
      <PropsTable
        label="Checkbox Props"
        rows={checkboxProps}
        note={<>其余原生 <code>&lt;input&gt;</code> 属性（不含 <code>type</code> 与 <code>children</code>）透传至复选框元素。</>}
      />
    </section>
  );
}
