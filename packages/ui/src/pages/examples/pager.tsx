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

function PagerSample({ row, page, total, customLabels = false, onPageChange }: {
  row: number;
  page: number;
  total: number;
  customLabels?: boolean;
  onPageChange: (page: number) => void;
}) {
  return (
    <Pager aria-label={`${customLabels ? "自定义文案" : "默认文案"} 第 ${row + 1} 行`}
      page={page} total={total} labels={customLabels ? itemLabels : undefined} onPageChange={onPageChange} />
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
  // 每行两个分页器共用同一个 page，左侧 page 列随翻页更新。
  const [pages, setPages] = useState(() => positions.map(({ page }) => page));
  const rows = positions.map((position, index) => ({ ...position, page: pages[index] }));
  const cells = propValueCells(rows, ["page", "total"]);
  const setRowPage = (row: number) => (page: number) =>
    setPages((current) => current.map((value, index) => index === row ? page : value));

  return (
    <section aria-labelledby="pager-title" className="mb-8">
      <h2 id="pager-title" className="text-lg">Pager 页码分页器</h2>
      <ExampleTable label="分页示例" columns={["page", "total", { label: "labels", values: ["default", "custom"] }]}>
        {rows.map(({ page, total }, index) => (
          <tr key={index}>
            {cells[index]}
            <td><PagerSample row={index} page={page} total={total} onPageChange={setRowPage(index)} /></td>
            <td><PagerSample row={index} page={page} total={total} customLabels onPageChange={setRowPage(index)} /></td>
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
