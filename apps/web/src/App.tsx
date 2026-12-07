import { useState } from "react";
import { Button } from "@pageloop/ui/components/button";

const appearances = [
  { variant: "primary", label: "下一题", icon: "→" },
  { variant: "ink", label: "导入教材", icon: "↑" },
  { variant: "secondary", label: "取消", icon: "↩" },
  { variant: "danger", label: "删除笔记", icon: "×" },
  { variant: "tool", label: "关闭", icon: "×" },
  { variant: "link", label: "返回表头", icon: "↑" },
] as const;

const shapes = ["rect", "pill", "circle"] as const;
const sizes = ["xs", "sm", "md", "lg"] as const;

const pressedButtonStyles = [
  "aria-pressed:border-transparent aria-pressed:bg-accent-soft",
  "aria-pressed:font-semibold aria-pressed:text-brand-accent",
  "dark:aria-pressed:border-brand-accent aria-pressed:button-enabled:hover:border-brand-accent",
  "dark:aria-pressed:button-enabled:hover:bg-control",
].join(" ");

type ButtonSampleProps = {
  appearance: (typeof appearances)[number];
  shape: (typeof shapes)[number];
  size: (typeof sizes)[number];
  disabled?: boolean;
};

function ButtonSample({ appearance, shape, size, disabled }: ButtonSampleProps) {
  const { variant, label, icon } = appearance;
  const props = { variant, shape, size, disabled };
  const content = shape === "circle" ? <span aria-hidden="true">{icon}</span> : label;
  const accessibleLabel = shape === "circle" ? label : undefined;

  if (variant === "link") {
    return (
      <Button {...props} asChild>
        <a href="#sizes" aria-label={accessibleLabel}>{content}</a>
      </Button>
    );
  }

  return <Button {...props} type="button" aria-label={accessibleLabel}>{content}</Button>;
}

export default function App() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));

  function toggleTheme() {
    setDark(document.documentElement.classList.toggle("dark"));
  }

  return (
    <main className="min-h-screen bg-background px-4 py-6 font-sans text-foreground sm:px-8 sm:py-10">
      <div className="mx-auto max-w-4xl">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 id="button-title" className="text-xl">Button 按钮</h1>
            <p className="mt-1 text-xs text-muted-foreground">
              默认外观为 primary，形状为 rect，尺寸为 md。
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            shape="pill"
            size="xs"
            aria-pressed={dark}
            className={pressedButtonStyles}
            onClick={toggleTheme}
          >
            深色模式
          </Button>
        </header>

        <div className="overflow-x-auto rounded-md border border-control-border">
          <table id="sizes" aria-labelledby="button-title" className="w-full min-w-[36rem] scroll-mt-4 text-left text-xs">
            <thead className="bg-practice-surface text-muted-foreground">
              <tr className="[&>th]:px-3 [&>th]:py-3">
                <th scope="col">外观</th>
                <th scope="col">形状</th>
                {sizes.map((size) => (
                  <th key={size} scope="col" className="text-center">
                    尺寸 <code>{size}</code>
                  </th>
                ))}
                <th scope="col" className="border-l border-control-border text-center">禁用 <code>md</code></th>
              </tr>
            </thead>
            {appearances.map((appearance) => (
              <tbody key={appearance.variant} className="border-t border-control-border">
                {shapes.map((shape, index) => (
                  <tr key={shape} className="border-b border-control-border last:border-b-0">
                    {index === 0 && (
                      <th scope="rowgroup" rowSpan={shapes.length} className="px-3 py-4 align-top">
                        <code>{appearance.variant}</code>
                      </th>
                    )}
                    <th scope="row" className="px-3 py-2 font-normal text-muted-foreground">
                      <code>{shape}</code>
                    </th>
                    {sizes.map((size) => (
                      <td key={size} className="px-2 py-2 text-center">
                        <ButtonSample appearance={appearance} shape={shape} size={size} />
                      </td>
                    ))}
                    <td className="border-l border-control-border px-2 py-2 text-center">
                      <ButtonSample appearance={appearance} shape={shape} size="md" disabled />
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </div>
    </main>
  );
}
