import { useState } from "react";
import { Pager } from "../../components/pager";
import { ExampleTable } from "./shared/example-table";
import { propValueCells } from "./shared/prop-value-cells";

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
    </section>
  );
}
