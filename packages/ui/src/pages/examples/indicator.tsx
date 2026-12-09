import { useState } from "react";
import { Indicator } from "../../components/indicator";
import { ExampleTable } from "./shared/example-table";
import { PropsTable, type PropRow } from "./shared/props-table";
import { segmentedDirections } from "./shared/navigation";

const fontSizes = ["小号", "标准字号", "大号"];
const sizeStyles = "relative whitespace-nowrap rounded-pill px-3 py-1 text-xs text-muted-foreground data-[selected=true]:font-semibold data-[selected=true]:text-foreground";

const indicatorProps: readonly PropRow[] = [
  {
    name: "activeSelector",
    type: "string",
    required: "是",
    description: "在直接父容器中匹配当前选中项的 CSS 选择器；无匹配项或目标不可见时自动隐藏",
  },
  {
    name: "orientation",
    type: '"horizontal" | "vertical"',
    required: "否",
    defaultValue: <>读父容器 <code>aria-orientation</code>，默认 <code>"horizontal"</code></>,
    description: "控制滑块尺寸过渡维度（横排过渡宽度，竖排过渡高度）",
  },
  {
    name: "className",
    type: "string",
    required: "否",
    description: "自定义胶囊滑块的底色、圆角、阴影或过渡样式",
  },
];

export function IndicatorExamples() {
  const [fontSize, setFontSize] = useState("标准字号");

  return (
    <section id="selection-indicator-title" aria-labelledby="indicator-title" className="mb-8 scroll-mt-14 md:scroll-mt-0">
      <h2 id="indicator-title" className="text-lg">Indicator 选中指示器</h2>
      <ExampleTable label="Indicator 选中指示器类型对照" columns={["orientation", "示例"]}>
        {segmentedDirections.map(({ orientation, label }) => (
          <tr key={orientation}>
            <th scope="row">{label}{orientation === "horizontal" ? "选择" : "预览"} <code>{orientation}</code></th>
            <td>
              <div role="group" aria-label={orientation === "horizontal" ? "横排文本字号" : "竖排字号预览"}
                className={`relative isolate inline-flex gap-1 bg-muted-foreground/15 p-0.75 dark:bg-practice-surface ${orientation === "vertical" ? "flex-col rounded-md" : "rounded-pill"}`}>
                <Indicator activeSelector='[data-selected="true"]' orientation={orientation} />
                {fontSizes.map((size) => orientation === "horizontal" ? (
                  <button key={size} type="button" aria-pressed={fontSize === size} data-selected={fontSize === size}
                    className={`${sizeStyles} cursor-pointer focus-visible:outline-2 focus-visible:outline-brand-accent`}
                    onClick={() => setFontSize(size)}>
                    {size}
                  </button>
                ) : (
                  <span key={size} aria-current={fontSize === size} data-selected={fontSize === size} className={sizeStyles}>
                    {size}
                  </span>
                ))}
              </div>
            </td>
          </tr>
        ))}
      </ExampleTable>
      <PropsTable
        label="Indicator Props"
        rows={indicatorProps}
        note={<>其余原生 <code>&lt;span&gt;</code> 属性（不含 <code>children</code> 与 <code>hidden</code>）透传至指示器元素；组件内部固定设置 <code>aria-hidden="true"</code>。</>}
      />
    </section>
  );
}
