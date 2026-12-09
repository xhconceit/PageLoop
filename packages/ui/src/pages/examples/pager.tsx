import { useState } from "react";
import { Pager } from "../../components/pager";
import { ExampleTable } from "./shared/example-table";
import { propValueCells } from "./shared/prop-value-cells";
import { PropsTable, type PropRow } from "./shared/props-table";

const itemLabels = {
  previous: "上一项",
  next: "下一项",
  empty: "暂无条目",
  status: (page: number, total: number) => `第 ${page} / ${total} 项`,
};

const positions = [
  { page: 3, total: 5 },
  { page: 1, total: 5 },
  { page: 5, total: 5 },
  { page: 1, total: 1 },
  { page: 0, total: 0 },
];

function PagerPreview({ page, total, customLabels = false }: {
  page: number;
  total: number;
  customLabels?: boolean;
}) {
  const labels = customLabels ? itemLabels : undefined;
  const status = total === 0 ? labels?.empty ?? "暂无页码" : labels?.status(page, total) ?? `${page} / ${total} 页`;
  const description = [
    status,
    page <= 1 && `${labels?.previous ?? "上一页"}禁用`,
    page >= total && `${labels?.next ?? "下一页"}禁用`,
  ].filter(Boolean).join("，");

  return (
    <div role="img" aria-label={description}>
      <Pager inert aria-hidden="true" page={page} total={total} labels={labels} onPageChange={() => {}} />
    </div>
  );
}

const pagerProps: readonly PropRow[] = [
  {
    name: "page",
    type: "number",
    required: "是",
    description: <>当前页码（从 <code>1</code> 开始，传入值会取整并限制在有效范围内）</>,
  },
  {
    name: "total",
    type: "number",
    required: "是",
    description: <>总页数（非正整数或 <code>&lt;= 0</code> 时视为 0 项，禁用两侧按钮并显示空状态）</>,
  },
  {
    name: "onPageChange",
    type: "(page: number) => void",
    required: "是",
    description: "点击上一页或下一页按钮时的回调，传入目标页码",
  },
  {
    name: "labels",
    type: "{ previous?: string; next?: string; empty?: string; status?: (page: number, total: number) => string }",
    required: "否",
    defaultValue: "默认中文文案",
    description: <>仅覆盖传入字段：<code>previous</code> 默认 <code>"上一页"</code>、<code>next</code> 默认 <code>"下一页"</code>、<code>empty</code> 默认 <code>"暂无页码"</code>、<code>status</code> 默认 <code>`${"{"}page{"}"} / ${"{"}total{"}"} 页`</code></>,
  },
  {
    name: "aria-label",
    type: "string",
    required: "否",
    defaultValue: <code>"分页"</code>,
    description: "分页导航区域的无障碍名称；同页有多个分页器时建议传入以区分",
  },
  {
    name: "aria-labelledby",
    type: "string",
    required: "否",
    description: "引用页面已有标题元素 ID 作为导航区域名称",
  },
  {
    name: "className",
    type: "string",
    required: "否",
    description: <>附加到外层 <code>&lt;nav&gt;</code> 的样式类名</>,
  },
];

export function PagerExamples() {
  const [currentPage, setPage] = useState(positions[0].page);
  const rows = positions.map((position, index) => index === 0 ? { ...position, page: currentPage } : position);
  const cells = propValueCells(rows, ["page", "total"]);

  return (
    <section aria-labelledby="pager-title" className="mb-8">
      <h2 id="pager-title" className="text-lg">Pager 页码分页器</h2>
      <ExampleTable label="分页示例" columns={["page", "total", { label: "labels", values: ["default", "custom"] }]}>
        {rows.map(({ page, total }, index) => (
          <tr key={index}>
            {cells[index]}
            <td>
              {index === 0
                ? <Pager page={page} total={total} onPageChange={setPage} />
                : <PagerPreview page={page} total={total} />}
            </td>
            <td><PagerPreview page={page} total={total} customLabels /></td>
          </tr>
        ))}
      </ExampleTable>
      <PropsTable
        label="Pager Props"
        rows={pagerProps}
        note={<>其余原生 <code>&lt;nav&gt;</code> 属性（不含 <code>children</code>）透传至分页导航容器。</>}
      />
    </section>
  );
}
