import { useState } from "react";
import { Select } from "../../components/select";
import { type PropRow, PropsTable } from "./shared/props-table";

const selectProps: readonly PropRow[] = [
  {
    name: "children",
    type: "ReactNode",
    required: "否",
    description: (
      <>
        传入 <code>&lt;option&gt;</code> 与 <code>&lt;optgroup&gt;</code>{" "}
        选项，下拉菜单与原生列表均实时同步读取
      </>
    ),
  },
  {
    name: "multiple",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: (
      <>
        为 <code>true</code> 时渲染为支持多选的原生可见列表框
      </>
    ),
  },
  {
    name: "size",
    type: "number",
    required: "否",
    description: (
      <>
        列表可见行数；<code>&gt; 1</code> 时渲染为原生列表框，否则为 Radix 下拉浮层菜单
      </>
    ),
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
    description: (
      <>
        选中项变更时触发的原生表单 <code>change</code> 回调
      </>
    ),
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
    description: (
      <>
        关联所属 <code>&lt;form&gt;</code> 的 ID，并在表单 <code>reset</code> 时同步恢复可见选项
      </>
    ),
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
    description: (
      <>
        控件 ID（下拉模式下挂在可见触发按钮上，配合 <code>&lt;label htmlFor&gt;</code> 使用）
      </>
    ),
  },
  {
    name: "aria-label",
    type: "string",
    required: "否",
    description: (
      <>
        未绑定 <code>&lt;label&gt;</code> 时提供无障碍名称
      </>
    ),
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
    description: (
      <>
        获取底层 <code>&lt;select&gt;</code> 元素引用
      </>
    ),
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
    description: (
      <>
        在子 <code>&lt;option&gt;</code> 上设置，用于禁用单个选项
      </>
    ),
  },
];

export function SelectExamples() {
  const [color, setColor] = useState("red");
  const missing = color === "";

  return (
    <section aria-labelledby="select-title" className="mb-8">
      <h2 id="select-title" className="text-lg">
        Select 下拉选择器
      </h2>
      <div className="mt-3 flex flex-wrap items-start gap-6 text-xs">
        <div className="w-52">
          <label htmlFor="select-color" className="mb-1 block">
            颜色（必选）
          </label>
          <Select
            id="select-color"
            required
            value={color}
            onChange={(event) => setColor(event.currentTarget.value)}
            aria-invalid={missing}
            aria-describedby={missing ? "select-color-error" : undefined}
          >
            <option value="">选择颜色</option>
            <option value="red">红色</option>
            <option value="green">绿色</option>
            <option value="blue">蓝色</option>
            <option value="gray" disabled>
              灰色（禁用）
            </option>
          </Select>
          <p id="select-color-error" className={missing ? "text-error mt-1" : "invisible mt-1"}>
            请选择颜色。
          </p>
        </div>
        <div className="w-52">
          <label htmlFor="select-color-disabled" className="text-muted-foreground mb-1 block">
            禁用
          </label>
          <Select id="select-color-disabled" disabled defaultValue="red">
            <option value="red">红色</option>
            <option value="green">绿色</option>
            <option value="blue">蓝色</option>
          </Select>
        </div>
      </div>
      <PropsTable
        label="Select Props"
        groups={[
          { key: "Select", rows: selectProps },
          { key: "option", rows: optionProps },
        ]}
        note={
          <>
            其余原生 <code>&lt;select&gt;</code> 属性透传至底层 <code>&lt;select&gt;</code> 元素；
            <code>hidden</code>、<code>style</code>、<code>title</code>、<code>tabIndex</code>、
            <code>autoFocus</code> 会同步至下拉触发按钮。放在 <code>Dialog</code>{" "}
            中时，菜单随弹窗显示在遮罩上方。
          </>
        }
      />
    </section>
  );
}
