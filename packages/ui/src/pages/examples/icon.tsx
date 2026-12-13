import { Icon, type IconSize, iconNames } from "../../components/icon";
import { ExampleTable } from "./shared/example-table";
import { type PropRow, PropsTable } from "./shared/props-table";

const sizes: readonly IconSize[] = ["sm", "md", "lg", "xl"];

const iconProps: readonly PropRow[] = [
  {
    name: "name",
    type: iconNames.map((name) => `"${name}"`).join(" | "),
    required: "是",
    description: (
      <>
        内置图标名称，外部仅通过 <code>@pageloop/ui</code> 统一托管的图标名调用
      </>
    ),
  },
  {
    name: "size",
    type: '"sm" | "md" | "lg" | "xl"',
    required: "否",
    defaultValue: <code>"md"</code>,
    description: (
      <>
        图标边长档位：<code>sm</code> 14px、<code>md</code> 16px、<code>lg</code> 20px、
        <code>xl</code> 24px
      </>
    ),
  },
  {
    name: "strokeWidth",
    type: "number | string",
    required: "否",
    defaultValue: <code>1.5</code>,
    description: "设置 SVG 图标的描边宽度",
  },
  {
    name: "aria-label",
    type: "string",
    required: "否",
    description: (
      <>
        独立图标的可读名称；传入时自动移除 <code>aria-hidden</code> 并设置 <code>role="img"</code>
      </>
    ),
  },
  {
    name: "aria-labelledby",
    type: "string",
    required: "否",
    description: (
      <>
        引用页面已有元素 ID 作为可读名称；同样自动切换为 <code>role="img"</code>
      </>
    ),
  },
  {
    name: "aria-hidden",
    type: 'boolean | "true" | "false"',
    required: "否",
    defaultValue: (
      <>
        无可读名称时 <code>true</code>
      </>
    ),
    description: "控制是否对读屏隐藏；装饰性图标默认隐藏",
  },
  {
    name: "className",
    type: "string",
    required: "否",
    description: (
      <>
        附加到 <code>&lt;svg&gt;</code> 的样式类名（颜色默认继承父级 <code>currentColor</code>）
      </>
    ),
  },
];

export function IconExamples() {
  return (
    <section aria-labelledby="icon-title" className="mb-8">
      <h2 id="icon-title" className="text-lg">
        Icon 图标
      </h2>
      <ul aria-label="内置图标列表" className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {iconNames.map((name) => (
          <li
            key={name}
            className="border-control-border flex items-center gap-2 rounded-md border px-3 py-2 text-xs"
          >
            <Icon name={name} />
            <code>{name}</code>
          </li>
        ))}
      </ul>
      <ExampleTable label="Icon 尺寸对照" columns={[{ label: "size", values: sizes }]}>
        <tr>
          {sizes.map((size) => (
            <td key={size}>
              <Icon name="upload" size={size} aria-label={size === "xl" ? "上传教材" : undefined} />
            </td>
          ))}
        </tr>
      </ExampleTable>
      <PropsTable
        label="Icon Props"
        rows={iconProps}
        note={
          <>
            其余原生 <code>&lt;svg&gt;</code> 属性（如 <code>role</code>）透传至底层{" "}
            <code>&lt;svg&gt;</code> 元素。
          </>
        }
      />
    </section>
  );
}
