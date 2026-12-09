import { useState } from "react";
import { Select } from "../../components/select";
import { ExampleTable } from "./shared/example-table";
import { propValueCells } from "./shared/prop-value-cells";
import { PropsTable, type PropRow } from "./shared/props-table";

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

const selectProps: readonly PropRow[] = [
  {
    name: "children",
    type: "ReactNode",
    required: "否",
    description: <>传入 <code>&lt;option&gt;</code> 与 <code>&lt;optgroup&gt;</code> 选项，下拉菜单与原生列表均实时同步读取</>,
  },
  {
    name: "multiple",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: <>为 <code>true</code> 时渲染为支持多选的原生可见列表框</>,
  },
  {
    name: "size",
    type: "number",
    required: "否",
    description: <>列表可见行数；<code>&gt; 1</code> 时渲染为原生列表框，否则为 Radix 下拉浮层菜单</>,
  },
  {
    name: "value",
    type: "string | readonly string[]",
    required: "否",
    description: "受控模式下的当前选中值（多选传字符串数组）",
  },
  {
    name: "defaultValue",
    type: "string | readonly string[]",
    required: "否",
    description: "非受控模式下的初始选中值",
  },
  {
    name: "onChange",
    type: "ChangeEventHandler<HTMLSelectElement>",
    required: "否",
    description: <>选中项变更时触发的原生表单 <code>change</code> 回调</>,
  },
  {
    name: "disabled",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: "禁用整个选择器",
  },
  {
    name: "required",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: "原生必填校验标记",
  },
  {
    name: "form",
    type: "string",
    required: "否",
    description: <>关联所属 <code>&lt;form&gt;</code> 的 ID，并在表单 <code>reset</code> 时同步恢复可见选项</>,
  },
  {
    name: "dir",
    type: '"ltr" | "rtl"',
    required: "否",
    description: "文本与下拉菜单布局方向",
  },
  {
    name: "id",
    type: "string",
    required: "否",
    description: <>控件 ID（下拉模式下挂在可见触发按钮上，配合 <code>&lt;label htmlFor&gt;</code> 使用）</>,
  },
  {
    name: "aria-label",
    type: "string",
    required: "否",
    description: <>未绑定 <code>&lt;label&gt;</code> 时提供无障碍名称</>,
  },
  {
    name: "aria-labelledby",
    type: "string",
    required: "否",
    description: "引用页面已有标签元素 ID 作为无障碍名称",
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
    description: "关联错误提示元素的 ID",
  },
  {
    name: "ref",
    type: "Ref<HTMLSelectElement>",
    required: "否",
    description: <>获取底层 <code>&lt;select&gt;</code> 元素引用</>,
  },
  {
    name: "className",
    type: "string",
    required: "否",
    description: "附加到下拉触发器或原生列表框的样式类名",
  },
];

const optionProps: readonly PropRow[] = [
  {
    name: "disabled",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: <>在子 <code>&lt;option&gt;</code> 上设置，用于禁用单个选项</>,
  },
];

export function SelectExamples() {
  return (
    <section aria-labelledby="select-title" className="mb-8">
      <h2 id="select-title" className="text-lg">Select 下拉选择器</h2>
      <ExampleTable label="Select 下拉选择器"
        columns={[...modeProps, { label: "选项禁用", values: ["none", "some", "all"] }, "disabled"]}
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
      <PropsTable
        label="Select Props"
        groups={[
          { key: "Select", rows: selectProps },
          { key: "option", rows: optionProps },
        ]}
        note={<>其余原生 <code>&lt;select&gt;</code> 属性透传至底层 <code>&lt;select&gt;</code> 元素；<code>hidden</code>、<code>style</code>、<code>title</code>、<code>tabIndex</code>、<code>autoFocus</code> 会同步至下拉触发按钮。</>}
      />
    </section>
  );
}
