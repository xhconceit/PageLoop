import { useState } from "react";
import { Pager } from "../../components/pager";
import { type PropRow, PropsTable } from "./shared/props-table";

const itemLabels = {
  previous: "上一项",
  next: "下一项",
  empty: "暂无条目",
  status: (page: number, total: number) => `第 ${page} / ${total} 项`,
};

const pagerProps: readonly PropRow[] = [
  {
    name: "page",
    type: "number",
    required: "是",
    description: (
      <>
        当前页码（从 <code>1</code> 开始，传入值会取整并限制在有效范围内）
      </>
    ),
  },
  {
    name: "total",
    type: "number",
    required: "是",
    description: (
      <>
        总页数（非正整数或 <code>&lt;= 0</code> 时视为 0 项，禁用两侧按钮并显示空状态）
      </>
    ),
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
    description: (
      <>
        仅覆盖传入字段：<code>previous</code> 默认 <code>"上一页"</code>、<code>next</code> 默认{" "}
        <code>"下一页"</code>、<code>empty</code> 默认 <code>"暂无页码"</code>、<code>status</code>{" "}
        默认{" "}
        <code>
          `${"{"}page{"}"} / ${"{"}total{"}"} 页`
        </code>
      </>
    ),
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
    description: (
      <>
        附加到外层 <code>&lt;nav&gt;</code> 的样式类名
      </>
    ),
  },
];

export function PagerExamples() {
  const [page, setPage] = useState(3);
  const [itemPage, setItemPage] = useState(1);

  return (
    <section aria-labelledby="pager-title" className="mb-8">
      <h2 id="pager-title" className="text-lg">
        Pager 页码分页器
      </h2>
      <div className="mt-3 flex flex-wrap items-center gap-8 text-xs">
        <div className="flex flex-col gap-1.5">
          <span className="text-muted-foreground">默认文案</span>
          <Pager aria-label="默认分页" page={page} total={5} onPageChange={setPage} />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-muted-foreground">自定义文案</span>
          <Pager
            aria-label="自定义文案分页"
            page={itemPage}
            total={5}
            labels={itemLabels}
            onPageChange={setItemPage}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-muted-foreground">空状态</span>
          <Pager aria-label="空状态分页" page={0} total={0} onPageChange={() => {}} />
        </div>
      </div>
      <PropsTable
        label="Pager Props"
        rows={pagerProps}
        note={
          <>
            设置 <code>aria-disabled</code> 后无法翻页，原可用的按钮仍可聚焦。其余原生{" "}
            <code>&lt;nav&gt;</code> 属性（不含 <code>children</code>）透传至分页导航容器。
          </>
        }
      />
    </section>
  );
}
