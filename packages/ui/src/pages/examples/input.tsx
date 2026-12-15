import { useState } from "react";
import { Input } from "../../components/input";
import { ExampleTable } from "./shared/example-table";
import { type PropRow, PropsTable } from "./shared/props-table";

const inputProps: readonly PropRow[] = [
  {
    name: "type",
    type: "HTMLInputTypeAttribute",
    required: "否",
    defaultValue: <code>"text"</code>,
    description: (
      <>
        输入类型；设为 <code>"search"</code> 时在左侧展示搜索图标并留出内边距
      </>
    ),
  },
  {
    name: "value",
    type: "string | number",
    required: "否",
    description: "受控模式下的输入值",
  },
  {
    name: "defaultValue",
    type: "string | number",
    required: "否",
    description: "非受控模式下的初始输入值，不能与 value 同时使用",
  },
  {
    name: "onChange",
    type: "ChangeEventHandler<HTMLInputElement>",
    required: "可编辑且受控时必填",
    description: "输入内容变更时的回调",
  },
  {
    name: "placeholder",
    type: "string",
    required: "否",
    description: "内容为空时的占位提示文案",
  },
  {
    name: "inputMode",
    type: '"none" | "text" | "decimal" | "numeric" | "tel" | "search" | "email" | "url"',
    required: "否",
    description: (
      <>
        移动端软键盘类型提示（如数字输入用 <code>"numeric"</code>）
      </>
    ),
  },
  {
    name: "readOnly",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: "只读状态（保留聚焦、复制与表单提交能力，不可修改）",
  },
  {
    name: "disabled",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description:
      "设置 disabled 或 aria-disabled 后禁用字段，跳过键盘聚焦和表单提交，搜索图标同步变灰",
  },
  {
    name: "hidden",
    type: "boolean",
    required: "否",
    description: (
      <>
        隐藏输入框；为 <code>true</code> 时直接隐藏，不渲染搜索图标包装容器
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
    name: "aria-invalid",
    type: 'boolean | "true" | "false"',
    required: "否",
    description: "标记校验失败状态，触发错误边框与焦点环样式",
  },
  {
    name: "aria-describedby",
    type: "string",
    required: "否",
    description: "关联错误提示元素的 ID",
  },
  {
    name: "className",
    type: "string",
    required: "否",
    description: <>附加到输入框外层元素的样式类名（搜索框同时作用于外层视觉容器）</>,
  },
];

export function InputExamples() {
  const [quantity, setQuantity] = useState("1");
  const invalid = !/^\d+$/.test(quantity) || Number(quantity) > 32;

  return (
    <section aria-labelledby="input-title" className="mb-8">
      <h2 id="input-title" className="text-lg">
        Input 输入框
      </h2>
      <ExampleTable
        label="Input 输入框"
        columns={["type", "default", "readOnly", "disabled"]}
        className="[&_td]:min-w-44 [&_th]:whitespace-nowrap"
      >
        <tr>
          <th scope="row">
            <code>text</code>
          </th>
          <td>
            <label htmlFor="input-quantity" className="mb-1 block">
              数量（0–32）
            </label>
            <Input
              id="input-quantity"
              value={quantity}
              inputMode="numeric"
              onChange={(event) => setQuantity(event.currentTarget.value)}
              aria-invalid={invalid}
              aria-describedby={invalid ? "input-quantity-error" : undefined}
            />
            <p id="input-quantity-error" className={invalid ? "text-error mt-1" : "invisible mt-1"}>
              请输入 0 到 32 之间的整数。
            </p>
          </td>
          <td>
            <Input readOnly aria-label="数量（只读）" value="1" />
          </td>
          <td>
            <Input disabled aria-label="数量（禁用）" value="1" />
          </td>
        </tr>
        <tr>
          <th scope="row">
            <code>search</code>
          </th>
          <td>
            <Input type="search" aria-label="搜索关键词" placeholder="搜索关键词" />
          </td>
          <td>
            <Input type="search" readOnly aria-label="关键词（只读）" value="蓝色" />
          </td>
          <td>
            <Input type="search" disabled aria-label="搜索（禁用）" placeholder="搜索不可用" />
          </td>
        </tr>
      </ExampleTable>
      <PropsTable
        label="Input Props"
        rows={inputProps}
        note={
          <>
            其余原生 <code>&lt;input&gt;</code> 属性透传至底层输入元素。
          </>
        }
      />
    </section>
  );
}
