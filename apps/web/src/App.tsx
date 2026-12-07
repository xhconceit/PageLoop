import { useState, type ReactNode } from "react";
import { Button } from "@pageloop/ui/components/button";

const pressedButtonStyles = [
  "aria-pressed:border-transparent aria-pressed:bg-accent-soft",
  "aria-pressed:font-semibold aria-pressed:text-brand-accent",
  "dark:aria-pressed:border-brand-accent aria-pressed:button-enabled:hover:border-brand-accent",
  "dark:aria-pressed:button-enabled:hover:bg-control",
].join(" ");

type ExampleGroupProps = {
  id: string;
  title: string;
  children: ReactNode;
};

function ExampleGroup({ id, title, children }: ExampleGroupProps) {
  return (
    <section id={id} aria-labelledby={id + "-title"} className="scroll-mt-4">
      <h2 id={id + "-title"} className="text-lg">{title}</h2>
      <ul className="mt-3 grid grid-cols-2 gap-y-4 rounded-md border border-control-border px-2 py-3 sm:grid-flow-col sm:auto-cols-fr sm:grid-cols-none">
        {children}
      </ul>
    </section>
  );
}

function Sample({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="flex min-w-0 flex-col items-center gap-1">
      <div className="flex h-10 items-center">{children}</div>
      <span className="text-xs text-muted-foreground">{label}</span>
    </li>
  );
}

export default function App() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));

  function toggleTheme() {
    setDark(document.documentElement.classList.toggle("dark"));
  }

  return (
    <main className="min-h-screen bg-background px-4 py-6 font-sans text-foreground sm:px-8">
      <div className="mx-auto grid max-w-4xl gap-6">
        <header className="border-b border-control-border pb-4">
          <h1 className="text-xl">Button 按钮</h1>
          <p className="mt-1 text-xs text-muted-foreground">默认使用 primary 外观、md 尺寸和 rect 圆角矩形。</p>
        </header>

        <ExampleGroup id="variants" title="外观与形状">
          <Sample label="primary · rect"><Button type="button">下一题</Button></Sample>
          <Sample label="ink"><Button type="button" variant="ink">导入教材</Button></Sample>
          <Sample label="secondary · pill">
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
          </Sample>
          <Sample label="danger"><Button type="button" variant="danger">删除笔记</Button></Sample>
          <Sample label="tool · circle">
            <Button type="button" variant="tool" shape="circle" size="sm" aria-label="关闭">×</Button>
          </Sample>
          <Sample label="link · asChild">
            <Button asChild variant="link" size="sm"><a href="#sizes">查看尺寸</a></Button>
          </Sample>
        </ExampleGroup>

        <ExampleGroup id="sizes" title="尺寸">
          {(["xs", "sm", "md", "lg"] as const).map((size) => (
            <Sample key={size} label={size}>
              <Button type="button" variant="ink" size={size}>导入教材</Button>
            </Sample>
          ))}
        </ExampleGroup>
      </div>
    </main>
  );
}
