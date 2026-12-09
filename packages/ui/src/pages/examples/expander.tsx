import { useState } from "react";
import { Expander, type ExpanderPosition } from "../../components/expander";
import { ExampleTable } from "./shared/example-table";
import { propValueCells } from "./shared/prop-value-cells";
import { PropsTable, type PropRow } from "./shared/props-table";

const expanderProps: readonly PropRow[] = [
  {
    name: "position",
    type: '"left" | "center" | "right"',
    required: "是",
    description: <><code>center</code> 显示左右两个按钮；<code>left</code> 只显示右箭头，<code>right</code> 只显示左箭头，单侧状态下胶囊更宽大并由单个按钮占满。</>,
  },
  {
    name: "onPositionChange",
    type: "(position: ExpanderPosition) => void",
    required: "是",
    description: <>点中间的箭头时传入对应方向，点单箭头时传入 <code>center</code>。调用方据此更新位置。</>,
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

const initialPositions: readonly ExpanderPosition[] = ["center", "left", "right"];

export function ExpanderExamples() {
  // 每行一个可操作的胶囊，左侧 position 列随切换更新。
  const [positions, setPositions] = useState<ExpanderPosition[]>(() => [...initialPositions]);
  const rows = positions.map((position) => ({ position }));
  const cells = propValueCells(rows, ["position"]);
  const setRowPosition = (row: number) => (position: ExpanderPosition) =>
    setPositions((current) => current.map((value, index) => index === row ? position : value));

  return (
    <section id="split-handle-title" aria-labelledby="expander-title" className="mb-8 scroll-mt-14 md:scroll-mt-0">
      <h2 id="expander-title" className="text-lg">
        <span id="split-view-controls-title" className="scroll-mt-14 md:scroll-mt-0">Expander 分栏显隐控件</span>
      </h2>
      <ExampleTable label="分栏视图状态" columns={["position", "示例"]} className="[&_thead_th:first-child]:w-1">
        {rows.map((row, index) => (
          <tr key={index}>
            {cells[index]}
            <td>
              <Expander aria-label={`分栏显隐控件 第 ${index + 1} 行`}
                position={row.position} onPositionChange={setRowPosition(index)} />
            </td>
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
