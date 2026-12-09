import { Banner } from "../../components/banner";
import { ExampleTable } from "./shared/example-table";

export function BannerExamples() {
  return (
    <section aria-labelledby="banner-title" className="mb-8">
      <h2 id="banner-title" className="text-lg">Banner 反馈横幅</h2>
      <ExampleTable label="反馈横幅外观" columns={["variant", "示例"]}>
        <tr>
          <th scope="row"><code>success</code></th>
          <td><Banner variant="success">更改已保存。</Banner></td>
        </tr>
        <tr>
          <th scope="row"><code>error</code></th>
          <td><Banner variant="error">保存失败，请重试。</Banner></td>
        </tr>
      </ExampleTable>
    </section>
  );
}
