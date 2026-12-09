import { useState } from "react";
import { Expander, type SplitView } from "../../components/expander";
import { ExampleTable } from "./shared/example-table";
import { PropsTable, type PropRow } from "./shared/props-table";

const views = ["both", "first", "second"] as const;
const visiblePanes: Record<SplitView, string> = {
  both: "第一栏和第二栏",
  first: "仅第一栏",
  second: "仅第二栏",
};

function ExpanderSample({ initialView }: { initialView: SplitView }) {
  const [view, setView] = useState(initialView);
  const interactive = initialView === "both";

  return (
    <div role={interactive ? undefined : "img"} aria-label={interactive ? undefined : visiblePanes[view]}>
      <Expander view={view} onViewChange={setView}
        firstPane={{ label: "第一栏" }} secondPane={{ label: "第二栏" }}
        inert={!interactive} aria-hidden={interactive ? undefined : true} />
    </div>
  );
}

const expanderProps: readonly PropRow[] = [
  {
    name: "view",
    type: '"both" | "first" | "second"',
    required: "是",
    description: "当前可见的分栏视图；仅单栏可见时禁用对应栏的收起按钮",
  },
  {
    name: "onViewChange",
    type: "(view: SplitView) => void",
    required: "是",
    description: "点击按钮切换分栏显示状态时的回调，传入下一目标视图",
  },
  {
    name: "firstPane",
    type: "{ id?: string; label: string }",
    required: "是",
    description: <><code>label</code> 用于生成按钮名称。关联第一栏面板时传入其 <code>id</code>。</>,
  },
  {
    name: "secondPane",
    type: "{ id?: string; label: string }",
    required: "是",
    description: <><code>label</code> 用于生成按钮名称。关联第二栏面板时传入其 <code>id</code>。</>,
  },
  {
    name: "aria-label",
    type: "string",
    required: "否",
    defaultValue: <code>"分栏显隐控件"</code>,
    description: "分组控件的无障碍名称；同页有多组分栏控件时用于区分",
  },
  {
    name: "className",
    type: "string",
    required: "否",
    description: "附加到外层分组容器的样式类名",
  },
];

export function ExpanderExamples() {
  return (
    <section id="split-handle-title" aria-labelledby="expander-title" className="mb-8 scroll-mt-14 md:scroll-mt-0">
      <h2 id="expander-title" className="text-lg">
        <span id="split-view-controls-title" className="scroll-mt-14 md:scroll-mt-0">Expander 分栏显隐控件</span>
      </h2>
      <ExampleTable label="分栏视图状态" columns={["view", "示例"]}>
        {views.map((view) => (
          <tr key={view}>
            <th scope="row" className="w-1 whitespace-nowrap"><code>{view}</code></th>
            <td><ExpanderSample initialView={view} /></td>
          </tr>
        ))}
      </ExampleTable>
      <PropsTable
        label="Expander Props"
        rows={expanderProps}
        note={<>其余原生 <code>&lt;div&gt;</code> 属性（不含 <code>children</code> 与 <code>role</code>）透传至外层分组容器，容器固定设置 <code>role="group"</code>。</>}
      />
    </section>
  );
}
