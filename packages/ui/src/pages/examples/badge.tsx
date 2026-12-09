import { Badge } from "../../components/badge";
import { ExampleTable } from "./shared/example-table";

export function BadgeExamples() {
  return (
    <section aria-labelledby="badge-title" className="mb-8">
      <h2 id="badge-title" className="text-lg">Badge 徽标</h2>
      <ExampleTable label="徽标外观" columns={["variant", "示例"]}>
        <tr>
          <th scope="row"><code>neutral</code>（默认）</th>
          <td><Badge>草稿</Badge></td>
        </tr>
        <tr><th scope="row"><code>accent</code></th><td><Badge variant="accent">进行中</Badge></td></tr>
        <tr><th scope="row"><code>success</code></th><td><Badge variant="success">已完成</Badge></td></tr>
        <tr><th scope="row"><code>error</code></th><td><Badge variant="error">失败</Badge></td></tr>
      </ExampleTable>
    </section>
  );
}
