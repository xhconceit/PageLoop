import { useState } from "react";
import { Pager } from "../../components/pager";
import { ExampleTable } from "./shared/example-table";

const itemLabels = {
  previous: "上一项",
  next: "下一项",
  empty: "暂无条目",
  status: (page: number, total: number) => `第 ${page} / ${total} 项`,
};

const positions = [
  { label: "中间页", page: 3, total: 5 },
  { label: "首页", page: 1, total: 5 },
  { label: "末页", page: 5, total: 5 },
  { label: "仅一项", page: 1, total: 1 },
  { label: "空数据", page: 0, total: 0 },
];

function PagerPreview({ position, customLabels = false }: {
  position: (typeof positions)[number];
  customLabels?: boolean;
}) {
  const { page, total } = position;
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
  const [page, setPage] = useState(positions[0].page);

  return (
    <section aria-labelledby="pager-title" className="mb-8">
      <h2 id="pager-title" className="text-lg">Pager 页码分页器</h2>
      <ExampleTable label="分页示例" columns={["初始位置", "默认文案", "自定义文案"]}>
        {positions.map((position, index) => (
          <tr key={position.label}>
            <th scope="row" className="whitespace-nowrap">{position.label}</th>
            <td>
              {index === 0
                ? <Pager page={page} total={position.total} onPageChange={setPage} />
                : <PagerPreview position={position} />}
            </td>
            <td><PagerPreview position={position} customLabels /></td>
          </tr>
        ))}
      </ExampleTable>
    </section>
  );
}
