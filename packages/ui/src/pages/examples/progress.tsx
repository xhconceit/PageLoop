import { Progress } from "../../components/progress";
import { ExampleTable } from "./shared/example-table";
import { type PropRow, PropsTable } from "./shared/props-table";

const progressStates = [
  { label: "未开始", value: 0 },
  { label: "进行中", value: 3 },
  { label: "已完成", value: 5 },
] as const;

const progressProps: readonly PropRow[] = [
  {
    name: "value",
    type: "number",
    required: "是",
    description: (
      <>
        当前完成数值，自动钳制在 <code>[0, max]</code> 区间（非有限数值按 <code>0</code> 处理）
      </>
    ),
  },
  {
    name: "max",
    type: "number",
    required: "否",
    defaultValue: <code>100</code>,
    description: (
      <>
        总量上限；需为大于 <code>0</code> 的有限数值，否则回退为 <code>100</code>
      </>
    ),
  },
  {
    name: "size",
    type: '"sm" | "md"',
    required: "否",
    defaultValue: <code>md</code>,
    description: "小号轨道为 38 × 3px，默认轨道为 110 × 6px。空间不足时轨道可缩短。",
  },
  {
    name: "showPercentage",
    type: "boolean",
    required: "否",
    defaultValue: <code>true</code>,
    description: "是否在轨道右侧显示四舍五入后的整数百分比",
  },
  {
    name: "aria-label",
    type: "string",
    required: "与 aria-labelledby 二选一",
    description: "为进度条提供读屏可识别的名称",
  },
  {
    name: "aria-labelledby",
    type: "string",
    required: "与 aria-label 二选一",
    description: "引用页面已有标题元素 ID 作为进度条无障碍名称",
  },
  {
    name: "className",
    type: "string",
    required: "否",
    description: (
      <>
        附加到外层进度条容器的样式类名（如传入 <code>w-full</code> 占满宽度）
      </>
    ),
  },
];

export function ProgressExamples() {
  return (
    <section aria-labelledby="progress-title" className="mb-8">
      <h2 id="progress-title" className="text-lg">
        Progress 进度条
      </h2>
      <ExampleTable
        label="进度条读数"
        columns={["value", "showPercentage", { label: "size", values: ["sm", "md"] }]}
      >
        {progressStates.flatMap(({ label, value }) =>
          [true, false].map((showPercentage) => {
            const name = `${label}（${showPercentage ? "显示百分比" : "隐藏百分比"}）`;
            return (
              <tr key={name}>
                {showPercentage ? (
                  <th scope="row" rowSpan={2}>
                    <code>{value}</code>
                  </th>
                ) : null}
                <th scope="row">
                  <code>{String(showPercentage)}</code>
                </th>
                <td>
                  <Progress
                    size="sm"
                    value={value}
                    max={5}
                    showPercentage={showPercentage}
                    aria-label={`小号${name}`}
                  />
                </td>
                <td>
                  <Progress
                    value={value}
                    max={5}
                    showPercentage={showPercentage}
                    aria-label={`默认${name}`}
                  />
                </td>
              </tr>
            );
          }),
        )}
      </ExampleTable>
      <PropsTable
        label="Progress Props"
        rows={progressProps}
        note={
          <>
            其余原生 <code>&lt;div&gt;</code> 属性（不含 <code>children</code>、<code>role</code> 与{" "}
            <code>aria-value*</code>）透传至 Radix <code>Progress.Root</code>。
          </>
        }
      />
    </section>
  );
}
