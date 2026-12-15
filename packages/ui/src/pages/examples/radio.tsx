import { useState } from "react";
import { Radio } from "../../components/radio";
import { type PropRow, PropsTable } from "./shared/props-table";

const options = [
  { value: "A", label: "选项 A", disabled: false },
  { value: "B", label: "选项 B", disabled: false },
  { value: "C", label: "选项 C（禁用）", disabled: true },
] as const;

const radioProps: readonly PropRow[] = [
  {
    name: "name",
    type: "string",
    required: "否",
    description: "将同组互斥单选框关联为同一字段的表单名称",
  },
  {
    name: "value",
    type: "string | number",
    required: "否",
    description: "当前单选项代表的表单提交值",
  },
  {
    name: "checked",
    type: "boolean",
    required: "否",
    description: "受控模式下的选中状态。重置表单时保留当前值",
  },
  {
    name: "defaultChecked",
    type: "boolean",
    required: "否",
    description: "非受控模式下的初始选中状态，不能与 checked 同时使用",
  },
  {
    name: "onChange",
    type: "ChangeEventHandler<HTMLInputElement>",
    required: "可编辑且受控时必填",
    description: "选中该单选项时的回调",
  },
  {
    name: "disabled",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: (
      <>
        设置 disabled 或 aria-disabled 后，浏览器会跳过该单选框的聚焦和提交。可用{" "}
        <code>&lt;fieldset disabled&gt;</code> 整组禁用
      </>
    ),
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
      <h2 id="radio-title" className="text-lg">
        Radio 单选框
      </h2>
      <div className="mt-3 flex flex-wrap items-start gap-8 text-xs">
        <fieldset className="flex flex-col gap-1.5">
          <legend className="text-muted-foreground mb-1.5">单选组</legend>
          {options.map(({ value, label, disabled }) => (
            <label
              key={value}
              className={
                disabled
                  ? "text-muted-foreground inline-flex cursor-not-allowed items-center gap-2"
                  : "inline-flex cursor-pointer items-center gap-2"
              }
            >
              <Radio
                name="radio-example"
                value={value}
                disabled={disabled}
                checked={selected === value}
                onChange={() => setSelected(value)}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <fieldset disabled className="text-muted-foreground flex flex-col gap-1.5">
          <legend className="mb-1.5">整组禁用</legend>
          <label className="inline-flex cursor-not-allowed items-center gap-2">
            <Radio name="radio-disabled-example" value="A" defaultChecked={false} />
            未选（禁用）
          </label>
          <label className="inline-flex cursor-not-allowed items-center gap-2">
            <Radio name="radio-disabled-example" value="B" defaultChecked />
            已选（禁用）
          </label>
        </fieldset>
      </div>
      <PropsTable
        label="Radio Props"
        rows={radioProps}
        note={
          <>
            其余原生 <code>&lt;input&gt;</code> 属性透传至单选框元素。
          </>
        }
      />
    </section>
  );
}
