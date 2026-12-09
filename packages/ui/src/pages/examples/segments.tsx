import { useState } from "react";
import { Segments, Segment } from "../../components/segments";
import { ExampleTable } from "./shared/example-table";
import { fileTabs, appearanceTabs, segmentedStates, segmentedDirections } from "./shared/navigation";

const segmentedExamples = [
  { variant: "pill", items: fileTabs.map(({ label }) => label) },
  { variant: "rail", items: appearanceTabs.map(({ label }) => label) },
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

export function SegmentsExamples() {
  const [selected, setSelected] = useState(fileTabs[0].value);
  return (
    <section id="segmented-group-title" aria-labelledby="segments-title" className="mb-8 scroll-mt-14 md:scroll-mt-0">
      <h2 id="segments-title" className="text-lg">Segments 分段控件</h2>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span id="segment-file-view" className="text-xs">文件视图</span>
        <Segments role="group" aria-labelledby="segment-file-view" activeSelector='[aria-pressed="true"]'>
          {fileTabs.map(({ value, label }) => (
            <Segment key={value} aria-pressed={selected === value} onClick={() => setSelected(value)}>
              {label}
            </Segment>
          ))}
        </Segments>
      </div>
      <h3 className="mt-4 text-xs font-semibold">外观预览</h3>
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
    </section>
  );
}
