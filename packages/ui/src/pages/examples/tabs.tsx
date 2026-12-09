import { Tabs, TabsList, TabsTrigger, TabsContent } from "../../components/tabs";
import { ExampleTable } from "./shared/example-table";
import { fileTabs, segmentedStates, segmentedDirections } from "./shared/navigation";

const previewLabels = ["常规", "通知", "隐私"] as const;
const fileViewTabs = [...fileTabs, { value: "shared", label: "共享", content: "暂无共享文件。" }];

function TabsPreview({ variant, direction, state }: {
  variant: "pill" | "rail";
  direction: (typeof segmentedDirections)[number];
  state: (typeof segmentedStates)[number];
}) {
  const selected = state === "全部禁用" ? "" : previewLabels[0];
  const disabled = previewLabels.filter((_, index) => state === "全部禁用" || (state === "部分禁用" && index === 1));
  const description = [
    `${variant} ${direction.label} ${state}`,
    `标签：${previewLabels.join("、")}`,
    selected ? `已选：${selected}` : "无选中项",
    disabled.length > 0 && `已禁用：${disabled.join("、")}`,
  ].filter(Boolean).join("。");

  return (
    <div role="img" aria-label={description}>
      <Tabs inert aria-hidden="true" value={selected} orientation={direction.orientation}>
        <TabsList variant={variant} aria-label="标签预览">
          {previewLabels.map((label) => (
            <TabsTrigger key={label} value={label} disabled={disabled.includes(label)}>{label}</TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
    </div>
  );
}

export function TabsExamples() {
  return (
    <section aria-labelledby="tabs-title" className="mb-8">
      <h2 id="tabs-title" className="text-lg">Tabs 标签页</h2>
      <div className="mt-3 rounded-md border border-control-border p-4 text-sm">
        <h3 id="tabs-file-view-title" className="mb-2 text-xs font-semibold">文件视图</h3>
        <Tabs defaultValue="all">
          <TabsList aria-labelledby="tabs-file-view-title">
            {fileViewTabs.map(({ value, label }) => (
              <TabsTrigger key={value} value={value} disabled={value === "shared"}>{label}</TabsTrigger>
            ))}
          </TabsList>
          {/* 面板放在同一网格单元，按当前屏宽下最高的内容预留空间。 */}
          <div className="grid">
            {fileViewTabs.map(({ value, content }) => (
              <TabsContent key={value} value={value} forceMount
                className="col-start-1 row-start-1 data-[state=inactive]:block data-[state=inactive]:invisible"
              >
                <p>{content}</p>
              </TabsContent>
            ))}
          </div>
        </Tabs>
      </div>
      <h3 className="mt-4 text-xs font-semibold">外观预览</h3>
      <ExampleTable label="Tabs 标签页类型对照"
        columns={["TabsList.variant", "Tabs.orientation", { label: "TabsTrigger.disabled", values: ["none", "some", "all"] }]}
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
                <td key={state}><TabsPreview variant={variant} direction={direction} state={state} /></td>
              ))}
            </tr>
          )),
        }))} />
    </section>
  );
}
