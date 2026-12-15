import { useState } from "react";
import { Expander, type ExpanderSide } from "../../components/expander";
import { type PropRow, PropsTable } from "./shared/props-table";

const expanderProps: readonly PropRow[] = [
  {
    name: "collapsed",
    type: '"left" | "right" | null',
    required: "是",
    description: (
      <>
        被收起的一栏。<code>null</code> 表示两栏都显示，胶囊内是左右两个收起按钮；<code>left</code>{" "}
        只显示右箭头，<code>right</code> 只显示左箭头，单侧状态下胶囊更宽大并由单个按钮占满。
      </>
    ),
  },
  {
    name: "onCollapsedChange",
    type: "(collapsed: ExpanderSide | null) => void",
    required: "是",
    description: (
      <>
        点收起按钮时传入对应的一栏，点恢复按钮时传入 <code>null</code>。调用方据此更新两栏布局。
      </>
    ),
  },
  {
    name: "controls",
    type: "{ left?: string; right?: string }",
    required: "否",
    description: (
      <>
        左右两栏元素的 <code>id</code>。传入后，收起和恢复某一栏的按钮通过{" "}
        <code>aria-controls</code> 关联该栏；缺省的一侧不输出该属性。
      </>
    ),
  },
  {
    name: "aria-label",
    type: "string",
    required: "否",
    defaultValue: <code>"分栏显隐控件"</code>,
    description: "分组控件的无障碍名称，同页有多组分栏控件时用于区分。",
  },
  {
    name: "className",
    type: "string",
    required: "否",
    description: "附加到外层分组容器的样式类名",
  },
];

export function ExpanderExamples() {
  const [collapsed, setCollapsed] = useState<ExpanderSide | null>(null);

  return (
    <section
      id="split-handle-title"
      aria-labelledby="expander-title"
      className="mb-8 scroll-mt-14 md:scroll-mt-0"
    >
      <h2 id="expander-title" className="text-lg">
        <span id="split-view-controls-title" className="scroll-mt-14 md:scroll-mt-0">
          Expander 分栏显隐控件
        </span>
      </h2>
      <div className="mt-3 flex items-center gap-4 text-xs">
        <Expander collapsed={collapsed} onCollapsedChange={setCollapsed} />
        <span className="text-muted-foreground">
          <code>collapsed</code>: <code>{String(collapsed)}</code>
        </span>
      </div>
      <PropsTable
        label="Expander Props"
        rows={expanderProps}
        note={
          <>
            设置 <code>aria-disabled</code> 后按钮仍可聚焦，无法收起和恢复栏位。其余原生{" "}
            <code>&lt;div&gt;</code> 属性（不含 <code>children</code> 与 <code>role</code>
            ）透传至外层分组容器，容器固定设置 <code>role="group"</code>。
          </>
        }
      />
    </section>
  );
}
