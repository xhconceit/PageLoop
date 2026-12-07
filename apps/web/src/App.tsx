import { useState } from "react";
import { Button } from "@pageloop/ui/components/button";
import { Input } from "@pageloop/ui/components/input";
import { Radio } from "@pageloop/ui/components/radio";
import { Select } from "@pageloop/ui/components/select";
import { Textarea } from "@pageloop/ui/components/textarea";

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

function InputExamples() {
  const [prefixLength, setPrefixLength] = useState("33");
  const invalidPrefix = !/^\d+$/.test(prefixLength) || Number(prefixLength) > 32;

  return (
    <section aria-labelledby="input-title" className="mb-8">
      <h2 id="input-title" className="text-lg">Input 输入框</h2>
      <div className="mt-3 grid items-start gap-4 rounded-md border border-control-border p-4 text-xs sm:grid-cols-2">
        <label className="grid gap-1.5 sm:col-span-2">
          搜索资料
          <Input type="search" placeholder="搜索书名、章节或笔记" />
        </label>
        <label className="grid gap-1.5">
          填空答案
          <Input placeholder="输入你的答案" />
        </label>
        <div className="grid gap-1.5">
          <label htmlFor="prefix-length">IPv4 前缀长度</label>
          <Input
            id="prefix-length"
            inputMode="numeric"
            value={prefixLength}
            onChange={(event) => setPrefixLength(event.currentTarget.value)}
            aria-invalid={invalidPrefix}
            aria-describedby={invalidPrefix ? "prefix-error" : undefined}
          />
          <p id="prefix-error" className={invalidPrefix ? "text-error" : "invisible"}>
            请输入 0 到 32 之间的整数。
          </p>
        </div>
        <label className="grid gap-1.5">
          已提交答案（只读）
          <Input readOnly value="最长前缀匹配" />
        </label>
        <label className="grid gap-1.5">
          填空答案（禁用）
          <Input disabled placeholder="本题尚未解锁" />
        </label>
      </div>
    </section>
  );
}

function SelectExamples() {
  const [chapter, setChapter] = useState("");
  const missingChapter = chapter === "";

  return (
    <section aria-labelledby="select-title" className="mb-8">
      <h2 id="select-title" className="text-lg">Select 下拉选择器</h2>
      <div className="mt-3 grid items-start gap-4 rounded-md border border-control-border p-4 text-xs sm:grid-cols-3">
        <div className="grid gap-1.5">
          <label htmlFor="bank-scope">题库范围</label>
          <Select id="bank-scope" defaultValue="all">
            <option value="all">全部题库（共 18 题）</option>
            <option value="chapter">当前章节</option>
            <option value="mistakes">我的错题</option>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="practice-chapter">练习章节（必选）</label>
          <Select
            id="practice-chapter"
            required
            value={chapter}
            onChange={(event) => setChapter(event.currentTarget.value)}
            aria-invalid={missingChapter}
            aria-describedby={missingChapter ? "chapter-error" : undefined}
          >
            <option value="">选择章节</option>
            <option value="addressing">IP 寻址</option>
            <option value="routing">路由选择</option>
          </Select>
          <p id="chapter-error" className={missingChapter ? "text-error" : "invisible"}>
            请选择一个练习章节。
          </p>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="related-textbook">关联教材（禁用）</label>
          <Select id="related-textbook" disabled defaultValue="">
            <option value="">暂无可用教材</option>
          </Select>
        </div>
      </div>
    </section>
  );
}

function TextareaExamples() {
  const [answer, setAnswer] = useState("");
  const missingAnswer = answer.trim().length === 0;

  return (
    <section aria-labelledby="textarea-title" className="mb-8">
      <h2 id="textarea-title" className="text-lg">Textarea 多行文本域</h2>
      <div className="mt-3 grid items-start gap-4 rounded-md border border-control-border p-4 text-xs sm:grid-cols-2">
        <div className="grid gap-1.5">
          <label htmlFor="study-note">学习笔记（自动高度，3–6 行）</label>
          <Textarea
            id="study-note"
            minRows={3}
            maxRows={6}
            defaultValue={"路由聚合将多个连续子网合并为超网。\n查找路由表时，按最长前缀匹配原则转发。"}
          />
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="short-answer">简答题作答（必填）</label>
          <Textarea
            id="short-answer"
            minRows={3}
            maxRows={6}
            placeholder="简述最长前缀匹配原则"
            required
            value={answer}
            onChange={(event) => setAnswer(event.currentTarget.value)}
            aria-invalid={missingAnswer}
            aria-describedby={missingAnswer ? "short-answer-error" : undefined}
          />
          <p id="short-answer-error" className={missingAnswer ? "text-error" : "invisible"}>
            请填写简答题答案。
          </p>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="submitted-answer">已提交的简答（只读）</label>
          <Textarea id="submitted-answer" readOnly value="优先选择与目的地址匹配且前缀最长的路由。" />
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="locked-note">补充笔记（禁用）</label>
          <Textarea id="locked-note" disabled placeholder="本节笔记尚未开放" />
        </div>
      </div>
    </section>
  );
}

function RadioExamples() {
  const [routeChoice, setRouteChoice] = useState("");
  const missingChoice = routeChoice === "";

  return (
    <section aria-labelledby="radio-title" className="mb-8">
      <h2 id="radio-title" className="text-lg">Radio 单选框</h2>
      <div className="mt-3 grid items-start gap-6 rounded-md border border-control-border p-4 text-xs sm:grid-cols-2">
        <fieldset className="min-w-0">
          <legend className="mb-2 font-semibold">多条路由匹配时，如何选择？（必选）</legend>
          <div className="grid gap-2">
            {[
              { key: "A", label: "选择跳数最少的路由" },
              { key: "B", label: "优先匹配广播地址" },
              { key: "C", label: "选择最长网络前缀" },
            ].map(({ key, label }) => (
              <label
                key={key}
                className="group flex cursor-pointer items-center gap-2 rounded-md border border-control-border px-3 py-2 hover:bg-practice-surface has-checked:border-brand-accent has-checked:bg-accent-soft"
              >
                <span className="font-semibold text-muted-foreground group-has-checked:text-brand-accent">{key}</span>
                <span className="flex-1">{label}</span>
                <Radio
                  name="route-match"
                  value={key}
                  required
                  checked={routeChoice === key}
                  onChange={(event) => setRouteChoice(event.currentTarget.value)}
                  aria-invalid={missingChoice}
                  aria-describedby={missingChoice ? "route-match-error" : undefined}
                />
              </label>
            ))}
          </div>
          <p id="route-match-error" className={missingChoice ? "mt-1.5 text-error" : "invisible mt-1.5"}>
            请选择一个答案。
          </p>
        </fieldset>
        <fieldset className="min-w-0">
          <legend className="mb-2 font-semibold">练习顺序</legend>
          <div className="grid gap-2">
            <label className="flex min-h-6 cursor-pointer items-center gap-2">
              <Radio name="practice-order" value="chapter" defaultChecked /> 章节顺序
            </label>
            <label className="flex min-h-6 cursor-pointer items-center gap-2">
              <Radio name="practice-order" value="shuffle" /> 随机顺序
            </label>
            <label className="flex min-h-6 cursor-not-allowed items-center gap-2 text-muted-foreground">
              <Radio name="practice-order" value="mistakes" disabled /> 错题优先（暂无错题）
            </label>
          </div>
        </fieldset>
      </div>
    </section>
  );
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
          <h1 className="text-xl">基础组件</h1>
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

        <RadioExamples />
        <TextareaExamples />
        <SelectExamples />
        <InputExamples />
        <h2 id="button-title" className="text-lg">Button 按钮</h2>
        <p className="mb-3 mt-1 text-xs text-muted-foreground">
          默认外观为 primary，形状为 rect，尺寸为 md。
        </p>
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
