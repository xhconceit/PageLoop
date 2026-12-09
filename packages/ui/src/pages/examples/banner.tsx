import { Banner } from "../../components/banner";
import { ExampleTable } from "./shared/example-table";
import { type PropRow, PropsTable } from "./shared/props-table";

const bannerProps: readonly PropRow[] = [
  {
    name: "variant",
    type: '"success" | "error"',
    required: "是",
    description: (
      <>
        反馈语义类型，决定图标（勾号/叉号）、配色与默认 <code>role</code>
      </>
    ),
  },
  {
    name: "children",
    type: "ReactNode",
    required: "是",
    description: "反馈提示消息内容，容器较窄时自动换行",
  },
  {
    name: "role",
    type: "AriaRole",
    required: "否",
    defaultValue: (
      <>
        <code>"status"</code>（<code>success</code>）/ <code>"alert"</code>（<code>error</code>）
      </>
    ),
    description: "覆盖默认的读屏播报优先级",
  },
  {
    name: "className",
    type: "string",
    required: "否",
    description: "附加到横幅外层容器的样式类名",
  },
];

export function BannerExamples() {
  return (
    <section aria-labelledby="banner-title" className="mb-8">
      <h2 id="banner-title" className="text-lg">
        Banner 反馈横幅
      </h2>
      <ExampleTable label="反馈横幅外观" columns={["variant", "示例"]}>
        <tr>
          <th scope="row">
            <code>success</code>
          </th>
          <td>
            <Banner variant="success">更改已保存。</Banner>
          </td>
        </tr>
        <tr>
          <th scope="row">
            <code>error</code>
          </th>
          <td>
            <Banner variant="error">保存失败，请重试。</Banner>
          </td>
        </tr>
      </ExampleTable>
      <PropsTable
        label="Banner Props"
        rows={bannerProps}
        note={
          <>
            其余原生 <code>&lt;div&gt;</code> 属性透传至横幅容器。
          </>
        }
      />
    </section>
  );
}
