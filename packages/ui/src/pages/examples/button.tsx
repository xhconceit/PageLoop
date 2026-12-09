import { Button } from "../../components/button";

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

  return (
    <Button type="button" variant={variant} shape={shape} size={size} disabled={disabled}
      aria-label={shape === "circle" ? `${variant} 圆形按钮（${size}）` : undefined}>
      {shape === "circle" ? <span aria-hidden="true">＋</span> : label}
    </Button>
  );
}

export function ButtonExamples() {
  return (
    <section aria-labelledby="button-title">
      <h2 id="button-title" className="text-lg">Button 按钮</h2>
      <div id="sizes" className="mt-3 scroll-mt-14 overflow-x-auto rounded-md border border-control-border md:scroll-mt-4">
        <table id="button-examples-table" aria-labelledby="button-title" className="w-full text-left text-xs [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2">
          <colgroup span={2} />
          <colgroup span={sizes.length} />
          <colgroup span={1} />
          <thead className="bg-practice-surface text-muted-foreground">
            <tr>
              <th scope="col" rowSpan={2}><code>variant</code></th>
              <th scope="col" rowSpan={2}><code>shape</code></th>
              <th scope="colgroup" colSpan={sizes.length} className="border-b border-control-border text-center"><code>size</code></th>
              <th scope="col" rowSpan={2}><code>disabled</code></th>
            </tr>
            <tr>
              {sizes.map((size) => <th key={size} scope="col"><code>{size}</code></th>)}
            </tr>
          </thead>
          {appearances.map((variant) => (
            <tbody key={variant} className="divide-y divide-control-border border-t border-control-border">
              {shapes.map((shape, index) => (
                <tr key={shape}>
                  {index === 0 && (
                    <th scope="rowgroup" rowSpan={shapes.length} className="align-top font-medium">
                      <code>{variant}</code>
                    </th>
                  )}
                  <th scope="row" className="font-normal"><code>{shape}</code></th>
                  {sizes.map((size) => (
                    <td key={size}><ButtonSample variant={variant} shape={shape} size={size} /></td>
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
    </section>
  );
}
