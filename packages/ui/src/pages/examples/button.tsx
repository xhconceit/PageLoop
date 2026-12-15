import { Button } from "../../components/button";
import { type PropRow, PropsTable } from "./shared/props-table";

const appearances = ["primary", "ink", "secondary", "danger", "tool", "link"] as const;
const shapes = ["rect", "pill", "circle"] as const;
const sizes = ["xs", "sm", "md", "lg"] as const;

type ButtonSampleProps = {
  variant: (typeof appearances)[number];
  shape?: (typeof shapes)[number];
  size?: (typeof sizes)[number];
  disabled?: boolean;
};

function ButtonSample({ variant, shape = "rect", size = "md", disabled }: ButtonSampleProps) {
  const label = disabled ? "禁用" : "按钮";
  if (variant === "link" && shape === "rect" && size === "md") {
    return (
      <Button variant={variant} disabled={disabled} asChild>
        <a href="#sizes">{disabled ? label : "查看尺寸"}</a>
      </Button>
    );
  }

  const content = shape === "circle" ? <span aria-hidden="true">＋</span> : label;

  return (
    <Button
      type="button"
      variant={variant}
      shape={shape}
      size={size}
      disabled={disabled}
      aria-label={shape === "circle" ? `${variant} 圆形按钮（${size}）` : undefined}
    >
      {content}
    </Button>
  );
}

const buttonProps: readonly PropRow[] = [
  {
    name: "variant",
    type: '"primary" | "ink" | "secondary" | "danger" | "tool" | "link"',
    required: "否",
    defaultValue: <code>"primary"</code>,
    description: "按钮操作语义外观",
  },
  {
    name: "size",
    type: '"xs" | "sm" | "md" | "lg"',
    required: "否",
    defaultValue: <code>"md"</code>,
    description: "按钮高度、内边距与字号档位",
  },
  {
    name: "shape",
    type: '"rect" | "pill" | "circle"',
    required: "否",
    defaultValue: <code>"rect"</code>,
    description: (
      <>
        按钮轮廓形状（<code>circle</code> 为等宽高正圆）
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
        通过 Radix <code>Slot.Root</code> 将按钮样式与禁用拦截合并到唯一子元素（如{" "}
        <code>&lt;a&gt;</code>）
      </>
    ),
  },
  {
    name: "type",
    type: '"button" | "submit" | "reset"',
    required: "否",
    defaultValue: (
      <>
        原生默认 <code>"submit"</code>
      </>
    ),
    description: (
      <>
        原生按钮行为类型；非提交操作建议显式传入 <code>"button"</code>
      </>
    ),
  },
  {
    name: "disabled",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: (
      <>
        禁用按钮；配合 <code>asChild</code> 渲染链接时会自动拦截激活并转为{" "}
        <code>aria-disabled="true"</code>
      </>
    ),
  },
  {
    name: "aria-disabled",
    type: 'boolean | "true" | "false"',
    required: "否",
    description: "保持可聚焦的禁用语义，同时拦截点击与回车/空格激活",
  },
  {
    name: "aria-pressed",
    type: 'boolean | "mixed"',
    required: "否",
    description: (
      <>
        切换按钮按下状态（可配合 <code>aria-pressed:*</code> 样式）
      </>
    ),
  },
  {
    name: "aria-label",
    type: "string",
    required: "否",
    description: "纯图标按钮必需的无障碍可读名称",
  },
  {
    name: "onClick",
    type: "MouseEventHandler<HTMLButtonElement> | MouseEventHandler<HTMLElement>",
    required: "否",
    description: "点击或键盘激活时触发。asChild 模式下事件来自子元素",
  },
  {
    name: "children",
    type: "ReactNode",
    required: "asChild 时必填",
    description: "按钮文案或图标内容。asChild 时传入单个元素",
  },
  {
    name: "className",
    type: "string",
    required: "否",
    description: "附加到按钮元素的样式类名",
  },
];

export function ButtonExamples() {
  return (
    <section aria-labelledby="button-title">
      <h2 id="button-title" className="text-lg">
        Button 按钮
      </h2>
      <div
        id="sizes"
        className="border-control-border mt-3 scroll-mt-14 overflow-x-auto rounded-md border md:scroll-mt-4"
      >
        <table
          id="button-examples-table"
          aria-labelledby="button-title"
          className="w-full text-left text-xs [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2"
        >
          <colgroup span={2} />
          <colgroup span={sizes.length} />
          <colgroup span={1} />
          <thead className="bg-practice-surface text-muted-foreground">
            <tr>
              <th scope="col" rowSpan={2}>
                <code>variant</code>
              </th>
              <th scope="col" rowSpan={2}>
                <code>shape</code>
              </th>
              <th
                scope="colgroup"
                colSpan={sizes.length}
                className="border-control-border border-b text-center"
              >
                <code>size</code>
              </th>
              <th scope="col" rowSpan={2}>
                <code>disabled</code>
              </th>
            </tr>
            <tr>
              {sizes.map((size) => (
                <th key={size} scope="col">
                  <code>{size}</code>
                </th>
              ))}
            </tr>
          </thead>
          {appearances.map((variant) => (
            <tbody
              key={variant}
              className="divide-control-border border-control-border divide-y border-t"
            >
              {shapes.map((shape, index) => (
                <tr key={shape}>
                  {index === 0 && (
                    <th scope="rowgroup" rowSpan={shapes.length} className="align-top font-medium">
                      <code>{variant}</code>
                    </th>
                  )}
                  <th scope="row" className="font-normal">
                    <code>{shape}</code>
                  </th>
                  {sizes.map((size) => (
                    <td key={size}>
                      <ButtonSample variant={variant} shape={shape} size={size} />
                    </td>
                  ))}
                  {index === 0 && (
                    <td rowSpan={shapes.length} className="align-top">
                      <ButtonSample variant={variant} disabled />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <PropsTable
        label="Button Props"
        rows={buttonProps}
        note={
          <>
            其余原生 <code>&lt;button&gt;</code> 属性透传至底层按钮或 Slot 子元素。
          </>
        }
      />
    </section>
  );
}
