import { useState } from "react";
import { Textarea } from "../../components/textarea";
import { ExampleTable } from "./shared/example-table";
import { propValueCells } from "./shared/prop-value-cells";

const heightProps = ["rows", "minRows", "maxRows"] as const;
const heightModes = [
  { label: "默认", props: {}, text: "多行文本" },
  { label: "固定初始 3 行", props: { rows: 3 }, text: "第一行\n第二行\n第三行" },
  { label: "自适应 · 至少 3 行", props: { minRows: 3 }, text: "第一行" },
  { label: "自适应 · 最多 6 行", props: { maxRows: 6 }, text: "第一行\n第二行\n第三行\n第四行\n第五行\n第六行\n第七行" },
  { label: "自适应 · 3–6 行", props: { minRows: 3, maxRows: 6 }, text: "第一行\n第二行" },
];

function RequiredComment({ minRows, maxRows }: { minRows: number; maxRows: number }) {
  const [comment, setComment] = useState("");
  const missing = !comment.trim();

  return (
    <>
      <label htmlFor="textarea-range-comment" className="mb-1 block">留言（必填）</label>
      <Textarea id="textarea-range-comment" minRows={minRows} maxRows={maxRows} required
        placeholder="输入留言" value={comment} onChange={(event) => setComment(event.currentTarget.value)}
        aria-invalid={missing} aria-describedby={missing ? "textarea-range-comment-error" : undefined} />
      <p id="textarea-range-comment-error" className={missing ? "mt-1 text-error" : "invisible mt-1"}>请填写留言。</p>
    </>
  );
}

export function TextareaExamples() {
  const cells = propValueCells(heightModes.map(({ props }) => props), heightProps);
  return (
    <section aria-labelledby="textarea-title" className="mb-8">
      <h2 id="textarea-title" className="text-lg">Textarea 多行文本域</h2>
      <ExampleTable label="Textarea 多行文本域" columns={[...heightProps, "default", "readOnly", "disabled"]}
        className="[&_td]:min-w-48 [&_th]:whitespace-nowrap">
        {heightModes.map(({ label, props, text }, index) => (
          <tr key={label}>
            {cells[index]}
            <td>
              {props.minRows !== undefined && props.maxRows !== undefined ? <RequiredComment {...props} /> : (
                <div role="img" aria-label={`${label}，内容为${text}`}>
                  <Textarea {...props} inert aria-hidden="true" defaultValue={text} />
                </div>
              )}
            </td>
            <td><Textarea {...props} readOnly aria-label={`${label}备注（只读）`} value={text} /></td>
            {index === 0 && (
              <td rowSpan={heightModes.length} className="align-top">
                <Textarea disabled aria-label="备注（禁用）" placeholder="不可编辑" />
              </td>
            )}
          </tr>
        ))}
      </ExampleTable>
    </section>
  );
}
