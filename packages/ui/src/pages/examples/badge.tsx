import { Badge } from "../../components/badge";
import { ExampleTable } from "./shared/example-table";
import { type PropRow, PropsTable } from "./shared/props-table";

const badgeProps: readonly PropRow[] = [
  {
    name: "children",
    type: "ReactNode",
    required: "是",
    description: "徽标内展示的题型、标签或学习状态文案",
  },
  {
    name: "variant",
    type: '"neutral" | "accent" | "success" | "error"',
    required: "否",
    defaultValue: <code>"neutral"</code>,
    description: "徽标语义底色与文字颜色变体",
  },
  {
    name: "className",
    type: "string",
    required: "否",
    description: (
      <>
        附加到徽标 <code>&lt;span&gt;</code> 的样式类名
      </>
    ),
  },
];

export function BadgeExamples() {
  return (
    <section aria-labelledby="badge-title" className="mb-8">
      <h2 id="badge-title" className="text-lg">
        Badge 徽标
      </h2>
      <ExampleTable label="徽标外观" columns={["variant", "示例"]}>
        <tr>
          <th scope="row">
            <code>neutral</code>（默认）
          </th>
          <td>
            <Badge>草稿</Badge>
          </td>
        </tr>
        <tr>
          <th scope="row">
            <code>accent</code>
          </th>
          <td>
            <Badge variant="accent">进行中</Badge>
          </td>
        </tr>
        <tr>
          <th scope="row">
            <code>success</code>
          </th>
          <td>
            <Badge variant="success">已完成</Badge>
          </td>
        </tr>
        <tr>
          <th scope="row">
            <code>error</code>
          </th>
          <td>
            <Badge variant="error">失败</Badge>
          </td>
        </tr>
      </ExampleTable>
      <PropsTable
        label="Badge Props"
        rows={badgeProps}
        note={
          <>
            其余原生 <code>&lt;span&gt;</code> 属性透传至徽标元素。
          </>
        }
      />
    </section>
  );
}
