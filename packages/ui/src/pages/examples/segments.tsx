import { useState } from "react";
import { Segments, Segment } from "../../components/segments";
import { ExampleTable } from "./shared/example-table";
import { PropsTable, type PropRow } from "./shared/props-table";
import { segmentedStates, segmentedDirections } from "./shared/navigation";

const periods = ["日", "周", "月"];
const segmentedExamples = [
  { variant: "pill", items: periods },
  { variant: "rail", items: ["布局", "颜色", "字体"] },
  { variant: "toolbar", items: ["选择", "画笔", "橡皮", "文本"] },
] as const;

function SegmentedPreview({ example, state, direction }: {
  example: (typeof segmentedExamples)[number];
  state: (typeof segmentedStates)[number];
  direction: (typeof segmentedDirections)[number];
}) {
  const disabledItems = example.items.filter((_, index) => state === "全部禁用" || (state === "部分禁用" && index === 1));
  const selected = state === "全部禁用" ? undefined : example.items[0];
  const description = [
    `${example.variant} ${direction.label} ${state}`,
    `分段项：${example.items.join("、")}`,
    selected ? `已选：${selected}` : "无选中项",
    disabledItems.length > 0 && `已禁用：${disabledItems.join("、")}`,
  ].filter(Boolean).join("。");
  return (
    <div role="img" aria-label={description}>
      <Segments inert aria-hidden="true" variant={example.variant} orientation={direction.orientation} activeSelector='[aria-pressed="true"]'>
        {example.items.map((label) => (
          <Segment key={label} aria-pressed={selected === label} disabled={disabledItems.includes(label)}>
            {label}
          </Segment>
        ))}
      </Segments>
    </div>
  );
}

const segmentsProps: readonly PropRow[] = [
  {
    name: "Segments.activeSelector",
    type: "string",
    required: "是",
    description: <>在轨道容器内匹配当前选中项的 CSS 选择器，供内置 <code>Indicator</code> 定位</>,
  },
  {
    name: "Segments.variant",
    type: '"pill" | "rail" | "toolbar"',
    required: "否",
    defaultValue: <code>"pill"</code>,
    description: "分段轨道与内部按钮的外观变体",
  },
  {
    name: "Segments.orientation",
    type: '"horizontal" | "vertical"',
    required: "否",
    defaultValue: <>读 <code>aria-orientation</code>，默认 <code>"horizontal"</code></>,
    description: "分段项排列方向及指示器尺寸过渡轴向",
  },
  {
    name: "Segments.indicatorSlot",
    type: "string",
    required: "否",
    defaultValue: <code>"indicator"</code>,
    description: <>传给内置 <code>Indicator</code> 的 <code>data-slot</code> 属性值</>,
  },
  {
    name: "Segments.asChild",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: <>通过 Radix <code>Slot.Root</code> 将轨道属性与样式合并到唯一子元素</>,
  },
  {
    name: "Segments.role",
    type: "AriaRole",
    required: "否",
    description: <>轨道语义角色（如独立用作按钮组时设为 <code>"group"</code>）</>,
  },
  {
    name: "Segments.aria-label",
    type: "string",
    required: "否",
    description: "为分段组提供无障碍名称",
  },
  {
    name: "Segments.aria-labelledby",
    type: "string",
    required: "否",
    description: "引用页面已有标题元素 ID 作为分段组名称",
  },
  {
    name: "Segments.aria-orientation",
    type: '"horizontal" | "vertical"',
    required: "否",
    description: <>声明轨道方向；省略 <code>orientation</code> 时会读取该属性</>,
  },
  {
    name: "Segments.children",
    type: "ReactNode",
    required: "否",
    description: <>分段按钮项（通常为一组 <code>Segment</code>）</>,
  },
  {
    name: "Segments.className",
    type: "string",
    required: "否",
    description: "附加到分段轨道容器的样式类名",
  },
];

const segmentItemProps: readonly PropRow[] = [
  {
    name: "Segment.asChild",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: <>通过 Radix <code>Slot.Root</code> 将分段项属性与样式合并到唯一子元素</>,
  },
  {
    name: "Segment.type",
    type: '"button" | "submit" | "reset"',
    required: "否",
    defaultValue: <code>"button"</code>,
    description: <>原生按钮类型（传入其他值时覆盖默认的 <code>"button"</code>）</>,
  },
  {
    name: "Segment.disabled",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: "禁用该分段项",
  },
  {
    name: "Segment.aria-pressed",
    type: 'boolean | "mixed"',
    required: "否",
    description: <>用作按钮组时标记按下状态，常配合 <code>activeSelector</code> 定位滑块</>,
  },
  {
    name: "Segment.onClick",
    type: "MouseEventHandler<HTMLButtonElement>",
    required: "否",
    description: "点击或键盘激活该分段项时的回调",
  },
  {
    name: "Segment.children",
    type: "ReactNode",
    required: "否",
    description: "分段项展示文案或图标",
  },
  {
    name: "Segment.className",
    type: "string",
    required: "否",
    description: "附加到分段按钮的样式类名",
  },
];

export function SegmentsExamples() {
  const [selected, setSelected] = useState(periods[0]);
  return (
    <section id="segmented-group-title" aria-labelledby="segments-title" className="mb-8 scroll-mt-14 md:scroll-mt-0">
      <h2 id="segments-title" className="text-lg">Segments 分段控件</h2>
      <Segments className="mt-3" role="group" aria-label="时间单位" activeSelector='[aria-pressed="true"]'>
        {periods.map((period) => (
          <Segment key={period} aria-pressed={selected === period} onClick={() => setSelected(period)}>
            {period}
          </Segment>
        ))}
      </Segments>
      <ExampleTable label="Segments 分段控件"
        columns={["Segments.variant", "Segments.orientation", { label: "Segment.disabled", values: ["none", "some", "all"] }]}
        className="[&_td]:whitespace-nowrap [&_th]:whitespace-nowrap"
        groups={segmentedExamples.map((example) => ({
          key: example.variant,
          rows: segmentedDirections.map((direction, index) => (
            <tr key={direction.orientation}>
              {index === 0 && (
                <th scope="rowgroup" rowSpan={segmentedDirections.length} className="align-top"><code>{example.variant}</code></th>
              )}
              <th scope="row"><code>{direction.orientation}</code></th>
              {segmentedStates.map((state) => (
                <td key={state}><SegmentedPreview example={example} state={state} direction={direction} /></td>
              ))}
            </tr>
          )),
        }))} />
      <PropsTable
        label="Segments Props"
        groups={[
          { key: "Segments", rows: segmentsProps },
          { key: "Segment", rows: segmentItemProps },
        ]}
        note={<>其余原生 <code>&lt;div&gt;</code> 属性透传至 <code>Segments</code>，其余原生 <code>&lt;button&gt;</code> 属性透传至 <code>Segment</code>。</>}
      />
    </section>
  );
}
