import { Progress } from "../../components/progress";
import { ExampleTable } from "./shared/example-table";

const progressStates = [
  { label: "未开始", value: 0 },
  { label: "进行中", value: 3 },
  { label: "已完成", value: 5 },
] as const;

export function ProgressExamples() {
  return (
    <section aria-labelledby="progress-title" className="mb-8">
      <h2 id="progress-title" className="text-lg">Progress 进度条</h2>
      <ExampleTable label="进度条读数" columns={["value", { label: "showPercentage", values: ["true", "false"] }]}>
        {progressStates.map(({ label, value }) => (
          <tr key={label}>
            <th scope="row" className="whitespace-nowrap"><code>{value}</code></th>
            <td><Progress value={value} max={5} aria-label={`${label}（显示百分比）`} /></td>
            <td><Progress value={value} max={5} showPercentage={false} aria-label={`${label}（隐藏百分比）`} /></td>
          </tr>
        ))}
      </ExampleTable>
    </section>
  );
}
