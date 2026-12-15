import { useLayoutEffect } from "react";
import { Button } from "../components/button";
import { useDarkMode } from "../hooks/use-dark-mode";
import { ComponentExamplesNavigation, componentCategories } from "./component-examples-navigation";
import { BadgeExamples } from "./examples/badge";
import { BannerExamples } from "./examples/banner";
import { ButtonExamples } from "./examples/button";
import { CheckboxExamples } from "./examples/checkbox";
import { DialogExamples } from "./examples/dialog";
import { ExpanderExamples } from "./examples/expander";
import { IconExamples } from "./examples/icon";
import { InputExamples } from "./examples/input";
import { PagerExamples } from "./examples/pager";
import { ProgressExamples } from "./examples/progress";
import { RadioExamples } from "./examples/radio";
import { SegmentsExamples } from "./examples/segments";
import { SelectExamples } from "./examples/select";
import { TabsExamples } from "./examples/tabs";
import { TextareaExamples } from "./examples/textarea";

const componentExamples = [
  {
    name: "Expander",
    label: "分栏显隐控件",
    category: "导航",
    id: "expander-title",
    Example: ExpanderExamples,
  },
  {
    name: "Segments",
    label: "分段控件",
    category: "导航",
    id: "segments-title",
    Example: SegmentsExamples,
  },
  { name: "Tabs", label: "标签页", category: "导航", id: "tabs-title", Example: TabsExamples },
  {
    name: "Pager",
    label: "页码分页器",
    category: "导航",
    id: "pager-title",
    Example: PagerExamples,
  },
  {
    name: "Progress",
    label: "进度条",
    category: "反馈",
    id: "progress-title",
    Example: ProgressExamples,
  },
  {
    name: "Banner",
    label: "反馈横幅",
    category: "反馈",
    id: "banner-title",
    Example: BannerExamples,
  },
  { name: "Badge", label: "徽标", category: "信息展示", id: "badge-title", Example: BadgeExamples },
  { name: "Icon", label: "图标", category: "信息展示", id: "icon-title", Example: IconExamples },
  {
    name: "Checkbox",
    label: "多选框",
    category: "表单",
    id: "checkbox-title",
    Example: CheckboxExamples,
  },
  { name: "Radio", label: "单选框", category: "表单", id: "radio-title", Example: RadioExamples },
  {
    name: "Textarea",
    label: "多行文本域",
    category: "表单",
    id: "textarea-title",
    Example: TextareaExamples,
  },
  {
    name: "Select",
    label: "下拉选择器",
    category: "表单",
    id: "select-title",
    Example: SelectExamples,
  },
  { name: "Input", label: "输入框", category: "表单", id: "input-title", Example: InputExamples },
  { name: "Dialog", label: "弹窗", category: "操作", id: "dialog-title", Example: DialogExamples },
  { name: "Button", label: "按钮", category: "操作", id: "button-title", Example: ButtonExamples },
] as const;

// 保留改名前的书签，目录链接和示例标题统一使用当前的 ID。
const legacySections: Record<string, string | undefined> = {
  "expander-title": "split-handle-title",
  "segments-title": "segmented-group-title",
};

const orderedComponentExamples = componentCategories.flatMap((category) =>
  componentExamples.filter((entry) => entry.category === category),
);

const pressedButtonStyles = [
  "aria-pressed:border-transparent aria-pressed:bg-accent-soft",
  "aria-pressed:font-semibold aria-pressed:text-brand-accent",
  "dark:aria-pressed:border-brand-accent aria-pressed:not-disabled:not-aria-disabled:hover:border-brand-accent",
  "dark:aria-pressed:not-disabled:not-aria-disabled:hover:bg-control",
].join(" ");

export default function ComponentExamplesPage() {
  const dark = useDarkMode();

  useLayoutEffect(() => {
    // 直达组件示例时，浏览器可能在 React 挂载标题前就已尝试定位。
    const id = window.location.hash.slice(1);
    if (id) {
      document.getElementById(id)?.scrollIntoView();
    }
  }, []);

  function toggleTheme() {
    document.documentElement.classList.toggle("dark");
  }

  return (
    <main className="bg-background text-foreground min-h-screen px-4 py-6 font-sans sm:px-8 sm:py-10">
      <div className="mx-auto max-w-6xl">
        <header className="mb-3 flex flex-wrap items-center justify-between gap-3 md:mb-5">
          <h1 className="text-2xl">基础组件</h1>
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

        <div className="flex flex-col gap-3 md:flex-row md:gap-6 lg:gap-8">
          <ComponentExamplesNavigation entries={orderedComponentExamples} />
          <div className="min-w-0 md:flex-1 max-md:[&_:is(h2,:focus-visible)]:scroll-mt-14 [&>section:last-child]:min-h-dvh">
            {orderedComponentExamples.map(({ id, name, label, Example }) => (
              <section
                key={id}
                id={legacySections[id]}
                aria-labelledby={id}
                className="mb-8 scroll-mt-14 last:mb-0 md:scroll-mt-0"
              >
                <h2
                  id={id}
                  tabIndex={-1}
                  className="focus-visible:outline-brand-accent text-lg focus-visible:outline-2 focus-visible:-outline-offset-2"
                >
                  <span
                    id={id === "expander-title" ? "split-view-controls-title" : undefined}
                    className="scroll-mt-14 md:scroll-mt-0"
                  >
                    {name} {label}
                  </span>
                </h2>
                <Example />
              </section>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
