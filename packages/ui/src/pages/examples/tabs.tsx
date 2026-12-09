import { Tabs, TabsList, TabsTrigger, TabsContent } from "../../components/tabs";
import { ExampleTable } from "./shared/example-table";
import { PropsTable, type PropRow } from "./shared/props-table";
import { segmentedStates, segmentedDirections } from "./shared/navigation";

const previewLabels = ["常规", "通知", "隐私"] as const;
const tabLabels = ["基本信息", "详情", "预览", "禁用"];

function TabsSample({ variant, direction, state }: {
  variant: "pill" | "rail";
  direction: (typeof segmentedDirections)[number];
  state: (typeof segmentedStates)[number];
}) {
  const selected = state === "全部禁用" ? "" : previewLabels[0];
  const disabled = previewLabels.filter((_, index) => state === "全部禁用" || (state === "部分禁用" && index === 1));

  return (
    <Tabs defaultValue={selected} orientation={direction.orientation}>
      <TabsList variant={variant} aria-label={`${variant} ${direction.label} ${state}`}>
        {previewLabels.map((label) => (
          <TabsTrigger key={label} value={label} disabled={disabled.includes(label)}>{label}</TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

const tabsRootProps: readonly PropRow[] = [
  {
    name: "defaultValue",
    type: "string",
    required: "与 value 二选一",
    description: "非受控模式下初始选中的标签值",
  },
  {
    name: "value",
    type: "string",
    required: "与 defaultValue 二选一",
    description: "受控模式下当前选中的标签值",
  },
  {
    name: "onValueChange",
    type: "(value: string) => void",
    required: "否",
    description: "选中标签变更时的回调",
  },
  {
    name: "orientation",
    type: '"horizontal" | "vertical"',
    required: "否",
    defaultValue: <code>"horizontal"</code>,
    description: <>标签排列方向与方向键导航轴向，同时同步至 <code>TabsList</code> 与内置指示器</>,
  },
  {
    name: "dir",
    type: '"ltr" | "rtl"',
    required: "否",
    defaultValue: <code>"ltr"</code>,
    description: "水平方向键导航与文本方向",
  },
  {
    name: "activationMode",
    type: '"automatic" | "manual"',
    required: "否",
    defaultValue: <code>"automatic"</code>,
    description: "方向键移动焦点时自动切换面板，或需按 Enter/空格手动激活",
  },
  {
    name: "asChild",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: "将根容器属性与样式合并到唯一子元素",
  },
  {
    name: "children",
    type: "ReactNode",
    required: "否",
    description: <>包含 <code>TabsList</code> 与对应的 <code>TabsContent</code></>,
  },
  {
    name: "className",
    type: "string",
    required: "否",
    description: "附加到根容器的样式类名",
  },
];

const tabsListProps: readonly PropRow[] = [
  {
    name: "variant",
    type: '"pill" | "rail"',
    required: "否",
    defaultValue: <code>"pill"</code>,
    description: "标签栏外观变体",
  },
  {
    name: "aria-label",
    type: "string",
    required: "与 aria-labelledby 二选一",
    description: "为整组标签提供无障碍名称",
  },
  {
    name: "aria-labelledby",
    type: "string",
    required: "与 aria-label 二选一",
    description: "引用页面已有标题元素 ID 作为标签栏名称",
  },
  {
    name: "loop",
    type: "boolean",
    required: "否",
    defaultValue: <code>true</code>,
    description: "方向键移至首尾标签时是否循环聚焦另一端",
  },
  {
    name: "asChild",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: "将标签栏属性与样式合并到唯一子元素",
  },
  {
    name: "children",
    type: "ReactNode",
    required: "否",
    description: <>一组 <code>TabsTrigger</code></>,
  },
  {
    name: "className",
    type: "string",
    required: "否",
    description: "附加到标签列表轨道的样式类名",
  },
];

const tabsTriggerProps: readonly PropRow[] = [
  {
    name: "value",
    type: "string",
    required: "是",
    description: <>与对应 <code>TabsContent</code> 配对的唯一标签值</>,
  },
  {
    name: "disabled",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: "禁用该标签；禁用后不可点击且方向键导航跳过",
  },
  {
    name: "asChild",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: "将标签按钮属性与样式合并到唯一子元素",
  },
  {
    name: "children",
    type: "ReactNode",
    required: "否",
    description: "标签按钮展示文案或图标",
  },
  {
    name: "className",
    type: "string",
    required: "否",
    description: "附加到标签按钮的样式类名",
  },
];

const tabsContentProps: readonly PropRow[] = [
  {
    name: "value",
    type: "string",
    required: "是",
    description: <>与对应 <code>TabsTrigger</code> 配对的内容面板值</>,
  },
  {
    name: "forceMount",
    type: "true",
    required: "否",
    description: "强制始终挂载未激活面板（常配合样式预留面板空间或做动画）",
  },
  {
    name: "asChild",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: "将内容面板属性与样式合并到唯一子元素",
  },
  {
    name: "children",
    type: "ReactNode",
    required: "否",
    description: "当前标签对应展示的内容",
  },
  {
    name: "className",
    type: "string",
    required: "否",
    description: "附加到内容面板的样式类名",
  },
];

export function TabsExamples() {
  return (
    <section aria-labelledby="tabs-title" className="mb-8">
      <h2 id="tabs-title" className="text-lg">Tabs 标签页</h2>
      <Tabs defaultValue={tabLabels[0]} className="mt-3 text-sm">
        <TabsList aria-label="标签页示例">
          {tabLabels.map((label) => (
            <TabsTrigger key={label} value={label} disabled={label === "禁用"}>{label}</TabsTrigger>
          ))}
        </TabsList>
        {tabLabels.map((label) => (
          <TabsContent key={label} value={label}>{label}面板</TabsContent>
        ))}
      </Tabs>
      <ExampleTable label="Tabs 标签页类型对照"
        columns={["variant", "orientation", { label: "子项禁用", values: ["none", "some", "all"] }]}
        className="[&_td]:min-w-40 [&_th]:whitespace-nowrap"
        groups={(["pill", "rail"] as const).map((variant) => ({
          key: variant,
          rows: segmentedDirections.map((direction, index) => (
            <tr key={direction.orientation}>
              {index === 0 && (
                <th scope="rowgroup" rowSpan={segmentedDirections.length} className="align-top"><code>{variant}</code></th>
              )}
              <th scope="row"><code>{direction.orientation}</code></th>
              {segmentedStates.map((state) => (
                <td key={state}><TabsSample variant={variant} direction={direction} state={state} /></td>
              ))}
            </tr>
          )),
        }))} />
      <PropsTable
        label="Tabs Props"
        groups={[
          { key: "Tabs", rows: tabsRootProps },
          { key: "TabsList", rows: tabsListProps },
          { key: "TabsTrigger", rows: tabsTriggerProps },
          { key: "TabsContent", rows: tabsContentProps },
        ]}
        note={<>其余属性透传至对应的 Radix Tabs 原语（<code>Root</code> / <code>List</code> / <code>Trigger</code> / <code>Content</code>）。</>}
      />
    </section>
  );
}
