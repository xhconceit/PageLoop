import { useState } from "react";
import { Textarea } from "../../components/textarea";
import { ExampleTable } from "./shared/example-table";
import { propValueCells } from "./shared/prop-value-cells";
import { type PropRow, PropsTable } from "./shared/props-table";

const heightProps = ["minRows", "maxRows"] as const;
const heightModes = [
  { label: "默认", props: {}, text: "多行文本" },
  { label: "自适应 · 3–6 行", props: { minRows: 3, maxRows: 6 }, text: "第一行\n第二行" },
];

function RequiredComment({ minRows, maxRows }: { minRows: number; maxRows: number }) {
  const [comment, setComment] = useState("");
  const missing = !comment.trim();

  return (
    <>
      <label htmlFor="textarea-range-comment" className="mb-1 block">
        留言（必填）
      </label>
      <Textarea
        id="textarea-range-comment"
        minRows={minRows}
        maxRows={maxRows}
        required
        placeholder="输入留言"
        value={comment}
        onChange={(event) => setComment(event.currentTarget.value)}
        aria-invalid={missing}
        aria-describedby={missing ? "textarea-range-comment-error" : undefined}
      />
      <p
        id="textarea-range-comment-error"
        className={missing ? "text-error mt-1" : "invisible mt-1"}
      >
        请填写留言。
      </p>
    </>
  );
}

const textareaProps: readonly PropRow[] = [
  {
    name: "minRows",
    type: "number",
    required: "否",
    description: (
      <>
        自适应高度的最小行数（<code>&gt;= 1</code> 向下取整）；传入 <code>minRows</code> 或{" "}
        <code>maxRows</code> 即启用自适应
      </>
    ),
  },
  {
    name: "maxRows",
    type: "number",
    required: "否",
    description: (
      <>
        自适应高度的最大行数（<code>&gt;= 1</code> 向下取整且不小于下限），超出后在框内滚动
      </>
    ),
  },
  {
    name: "rows",
    type: "number",
    required: "否",
    description: (
      <>
        原生初始行数；仅传 <code>maxRows</code> 时也参与最小行数推导
      </>
    ),
  },
  {
    name: "value",
    type: "string",
    required: "否",
    description: "受控模式下的文本内容",
  },
  {
    name: "defaultValue",
    type: "string",
    required: "否",
    description: "非受控模式下的初始文本内容，不能与 value 同时使用",
  },
  {
    name: "onChange",
    type: "ChangeEventHandler<HTMLTextAreaElement>",
    required: "可编辑且受控时必填",
    description: "文本内容变化时的回调",
  },
  {
    name: "placeholder",
    type: "string",
    required: "否",
    description: "内容为空时的占位提示文案",
  },
  {
    name: "readOnly",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: "只读状态（保留聚焦、复制与表单提交能力，不可编辑）",
  },
  {
    name: "disabled",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: "设置 disabled 或 aria-disabled 后禁用字段，跳过键盘聚焦和表单提交",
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
    description: "标记校验失败状态，触发错误边框与焦点环样式",
  },
  {
    name: "aria-describedby",
    type: "string",
    required: "否",
    description: "关联错误提示元素的 ID",
  },
  {
    name: "style",
    type: "CSSProperties",
    required: "否",
    description: (
      <>
        内联样式（自适应高度模式下与 <code>react-textarea-autosize</code> 类型一致）
      </>
    ),
  },
  {
    name: "ref",
    type: "Ref<HTMLTextAreaElement>",
    required: "否",
    description: (
      <>
        获取底层 <code>&lt;textarea&gt;</code> 元素引用
      </>
    ),
  },
  {
    name: "className",
    type: "string",
    required: "否",
    description: "附加到文本域的样式类名",
  },
];

export function TextareaExamples() {
  const cells = propValueCells(
    heightModes.map(({ props }) => props),
    heightProps,
  );
  return (
    <section aria-labelledby="textarea-title" className="mb-8">
      <h2 id="textarea-title" className="text-lg">
        Textarea 多行文本域
      </h2>
      <ExampleTable
        label="Textarea 多行文本域"
        columns={[...heightProps, "default", "readOnly", "disabled"]}
        className="[&_td]:min-w-48 [&_th]:whitespace-nowrap"
      >
        {heightModes.map(({ label, props, text }, index) => (
          <tr key={label}>
            {cells[index]}
            <td>
              {props.minRows !== undefined && props.maxRows !== undefined ? (
                <RequiredComment {...props} />
              ) : (
                <Textarea {...props} aria-label={`${label}备注`} defaultValue={text} />
              )}
            </td>
            <td>
              <Textarea {...props} readOnly aria-label={`${label}备注（只读）`} value={text} />
            </td>
            {index === 0 && (
              <td rowSpan={heightModes.length} className="align-top">
                <Textarea disabled aria-label="备注（禁用）" placeholder="不可编辑" />
              </td>
            )}
          </tr>
        ))}
      </ExampleTable>
      <PropsTable
        label="Textarea Props"
        rows={textareaProps}
        note={
          <>
            其余原生 <code>&lt;textarea&gt;</code> 属性透传至底层文本域元素。
          </>
        }
      />
    </section>
  );
}
