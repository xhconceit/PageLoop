import { useState } from "react";
import { Segment, Segments } from "../../components/segments";
import { ExampleTable } from "./shared/example-table";
import { segmentedDirections, segmentedShapes, segmentedSizes } from "./shared/navigation";
import { type PropRow, PropsTable } from "./shared/props-table";

const periods = ["日", "周", "月"] as const;
const demoPeriods = ["日", "周", "月", "年"] as const;
const segmentedExamples = [
  { variant: "solid", items: periods },
  { variant: "outline", items: ["布局", "颜色", "字体"] },
  { variant: "elevated", items: ["选择", "画笔", "橡皮", "文本"] },
] as const;

type SegmentedSampleProps = {
  example: (typeof segmentedExamples)[number];
  direction: (typeof segmentedDirections)[number];
  shape?: (typeof segmentedShapes)[number];
  size?: (typeof segmentedSizes)[number];
  disabled?: boolean;
};

function SegmentedSample({
  example,
  direction,
  shape = "pill",
  size = "md",
  disabled = false,
}: SegmentedSampleProps) {
  const label = disabled
    ? `${example.variant} 禁用`
    : `${example.variant} ${direction.label} ${shape} ${size}`;
  return (
    <Segments
      role="group"
      aria-label={label}
      variant={example.variant}
      size={size}
      shape={shape}
      orientation={direction.orientation}
      aria-orientation={direction.orientation}
      disabled={disabled}
      defaultValue={disabled ? undefined : example.items[0]}
    >
      {example.items.map((itemLabel) => (
        <Segment key={itemLabel} value={itemLabel}>
          {itemLabel}
        </Segment>
      ))}
    </Segments>
  );
}

const segmentsProps: readonly PropRow[] = [
  {
    name: "value",
    type: "string",
    required: "否",
    description: "受控模式下当前选中的分段值，与某个 Segment 的 value 对应",
  },
  {
    name: "defaultValue",
    type: "string",
    required: "否",
    description: "非受控模式下的初值，不能与 value 同时使用。省略时初始没有选中项",
  },
  {
    name: "onValueChange",
    type: "(value: string) => void",
    required: "受控时必填",
    description: "激活其他分段项时传入对应的 value。再次激活当前项不会触发",
  },
  {
    name: "variant",
    type: '"solid" | "outline" | "elevated"',
    required: "否",
    defaultValue: <code>"solid"</code>,
    description: "分段轨道、文字与指示块的视觉表面",
  },
  {
    name: "size",
    type: '"sm" | "md"',
    required: "否",
    defaultValue: <code>"md"</code>,
    description: "分段控件的间距、内边距与字号档位",
  },
  {
    name: "shape",
    type: '"pill" | "rect"',
    required: "否",
    defaultValue: <code>"pill"</code>,
    description: "轨道、分段项与指示块的圆角轮廓（竖排胶囊轨道自动使用中圆角）",
  },
  {
    name: "orientation",
    type: '"horizontal" | "vertical"',
    required: "否",
    defaultValue: (
      <>
        读 <code>aria-orientation</code>，默认 <code>"horizontal"</code>
      </>
    ),
    description: "分段项排列方向及指示器尺寸过渡轴向",
  },
  {
    name: "disabled",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: (
      <>
        禁用组内所有 <code>Segment</code>。设置 <code>aria-disabled</code> 也可禁用整组
      </>
    ),
  },
  {
    name: "asChild",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: (
      <>
        通过 Radix <code>Slot.Root</code> 将轨道属性与样式合并到唯一子元素
      </>
    ),
  },
  {
    name: "role",
    type: "AriaRole",
    required: "否",
    description: (
      <>
        轨道语义角色（如独立用作按钮组时设为 <code>"group"</code>）
      </>
    ),
  },
  {
    name: "aria-label",
    type: "string",
    required: "否",
    description: "为分段组提供无障碍名称",
  },
  {
    name: "aria-labelledby",
    type: "string",
    required: "否",
    description: "引用页面已有标题元素 ID 作为分段组名称",
  },
  {
    name: "aria-orientation",
    type: '"horizontal" | "vertical"',
    required: "否",
    description: (
      <>
        声明轨道方向；省略 <code>orientation</code> 时会读取该属性
      </>
    ),
  },
  {
    name: "children",
    type: "ReactNode",
    required: "asChild 时必填",
    description: (
      <>
        分段按钮项（通常为一组 <code>Segment</code>）
      </>
    ),
  },
  {
    name: "className",
    type: "string",
    required: "否",
    description: "附加到分段轨道容器的样式类名",
  },
];

const segmentItemProps: readonly PropRow[] = [
  {
    name: "asChild",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: (
      <>
        通过 Radix <code>Slot.Root</code> 将分段项属性与样式合并到唯一子元素
      </>
    ),
  },
  {
    name: "type",
    type: '"button" | "submit" | "reset"',
    required: "否",
    defaultValue: <code>"button"</code>,
    description: (
      <>
        原生按钮类型（传入其他值时覆盖默认的 <code>"button"</code>）
      </>
    ),
  },
  {
    name: "disabled",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: "禁用分段项并阻止子链接跳转。仅使用 aria-disabled 时仍可聚焦",
  },
  {
    name: "value",
    type: "string",
    required: "否",
    description: (
      <>
        分段值。传入后由 <code>Segments</code> 管理选中状态并设置 <code>aria-pressed</code>
        ；省略时由外层（如 Tabs）自行标记选中项
      </>
    ),
  },
  {
    name: "onClick",
    type: "MouseEventHandler<HTMLButtonElement> | MouseEventHandler<HTMLElement>",
    required: "否",
    description: "在分段选择前触发，可用 preventDefault() 取消选择。asChild 模式下事件来自子元素",
  },
  {
    name: "children",
    type: "ReactNode",
    required: "asChild 时必填",
    description: "分段项展示文案或图标。asChild 时传入单个元素",
  },
  {
    name: "className",
    type: "string",
    required: "否",
    description: "附加到分段按钮的样式类名",
  },
];

export function SegmentsExamples() {
  const [selected, setSelected] = useState<string>(demoPeriods[0]);
  const rowsPerVariant = segmentedDirections.length * segmentedShapes.length;
  return (
    <section
      id="segmented-group-title"
      aria-labelledby="segments-title"
      className="mb-8 scroll-mt-14 md:scroll-mt-0"
    >
      <h2 id="segments-title" className="text-lg">
        Segments 分段控件
      </h2>
      <Segments
        className="mt-3"
        role="group"
        aria-label="时间单位"
        value={selected}
        onValueChange={setSelected}
      >
        {demoPeriods.map((period) => (
          <Segment key={period} value={period} disabled={period === "年"}>
            {period}
          </Segment>
        ))}
      </Segments>
      <ExampleTable
        samplesFirst
        label="Segments 分段控件"
        columns={[
          "variant",
          "orientation",
          "shape",
          { label: "size", values: segmentedSizes },
          "disabled",
        ]}
        className="[&_td]:whitespace-nowrap [&_th]:whitespace-nowrap"
        groups={segmentedExamples.map((example) => ({
          key: example.variant,
          rows: segmentedDirections.flatMap((direction, directionIndex) =>
            segmentedShapes.map((shape, shapeIndex) => (
              <tr key={`${direction.orientation}:${shape}`}>
                {directionIndex === 0 && shapeIndex === 0 && (
                  <th scope="rowgroup" rowSpan={rowsPerVariant} className="align-top">
                    <code>{example.variant}</code>
                  </th>
                )}
                {shapeIndex === 0 && (
                  <th scope="row" rowSpan={segmentedShapes.length} className="align-top">
                    <code>{direction.orientation}</code>
                  </th>
                )}
                <th scope="row" className="font-normal">
                  <code>{shape}</code>
                </th>
                {segmentedSizes.map((size) => (
                  <td key={size}>
                    <SegmentedSample
                      example={example}
                      direction={direction}
                      shape={shape}
                      size={size}
                    />
                  </td>
                ))}
                {directionIndex === 0 && shapeIndex === 0 && (
                  <td rowSpan={rowsPerVariant} className="align-top">
                    <SegmentedSample
                      example={example}
                      direction={segmentedDirections[0]}
                      disabled
                    />
                  </td>
                )}
              </tr>
            )),
          ),
        }))}
      />
      <PropsTable
        label="Segments Props"
        groups={[
          { key: "Segments", rows: segmentsProps },
          { key: "Segment", rows: segmentItemProps },
        ]}
        note={
          <>
            其余原生 <code>&lt;div&gt;</code> 属性透传至 <code>Segments</code>，其余原生{" "}
            <code>&lt;button&gt;</code> 属性透传至 <code>Segment</code>。
          </>
        }
      />
    </section>
  );
}
