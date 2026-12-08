import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Badge } from "@pageloop/ui/components/badge";
import { Banner } from "@pageloop/ui/components/banner";
import { Button } from "@pageloop/ui/components/button";
import { Checkbox } from "@pageloop/ui/components/checkbox";
import { Input } from "@pageloop/ui/components/input";
import { Pager } from "@pageloop/ui/components/pager";
import { Progress } from "@pageloop/ui/components/progress";
import { Radio } from "@pageloop/ui/components/radio";
import { ReferenceBox } from "@pageloop/ui/components/reference-box";
import { Select } from "@pageloop/ui/components/select";
import { SelectionToolbar, type SelectionAction } from "@pageloop/ui/components/selection-toolbar";
import { PaneToggle, type SplitView } from "@pageloop/ui/components/pane-toggle";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@pageloop/ui/components/tabs";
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

const optionCardStyles = [
  "group flex cursor-pointer items-center gap-2 rounded-md border border-control-border px-3 py-2",
  "hover:bg-practice-surface has-checked:border-brand-accent has-checked:bg-accent-soft",
].join(" ");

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
                className={optionCardStyles}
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

const reviewSources = [
  { value: "textbook", label: "教材原文" },
  { value: "notes", label: "学习笔记" },
  { value: "practice", label: "章节练习" },
];

function toggleSelection(values: string[], value: string) {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

function CheckboxExamples() {
  const [answers, setAnswers] = useState<string[]>([]);
  const [sources, setSources] = useState(["textbook"]);
  const missingAnswer = answers.length === 0;
  const allSourcesChecked = sources.length === reviewSources.length;
  const someSourcesChecked = sources.length > 0 && !allSourcesChecked;

  return (
    <section aria-labelledby="checkbox-title" className="mb-8">
      <h2 id="checkbox-title" className="text-lg">Checkbox 多选框</h2>
      <div className="mt-3 grid items-start gap-6 rounded-md border border-control-border p-4 text-xs sm:grid-cols-2">
        <fieldset
          className="min-w-0"
          aria-invalid={missingAnswer}
          aria-describedby={missingAnswer ? "cidr-error" : undefined}
        >
          <legend className="mb-2 font-semibold">CIDR 有哪些特点？（至少选一项）</legend>
          <div className="grid gap-2">
            {[
              { key: "A", label: "支持超网路由聚合" },
              { key: "B", label: "严格按 A/B/C 类划分网络" },
              { key: "C", label: "用前缀长度表示网络范围" },
            ].map(({ key, label }) => (
              <label key={key} className={optionCardStyles}>
                <span className="font-semibold text-muted-foreground group-has-checked:text-brand-accent">{key}</span>
                <span className="flex-1">{label}</span>
                <Checkbox
                  name="cidr-features"
                  value={key}
                  checked={answers.includes(key)}
                  onChange={() => setAnswers((current) => toggleSelection(current, key))}
                />
              </label>
            ))}
          </div>
          <p id="cidr-error" className={missingAnswer ? "mt-1.5 text-error" : "invisible mt-1.5"}>
            请至少选择一项。
          </p>
        </fieldset>
        <fieldset className="min-w-0">
          <legend className="mb-2 font-semibold">复习资料范围</legend>
          <label className="mb-2 flex min-h-6 cursor-pointer items-center gap-2 border-b border-control-border pb-2">
            <Checkbox
              checked={allSourcesChecked}
              indeterminate={someSourcesChecked}
              onChange={(event) => setSources(event.currentTarget.checked ? reviewSources.map(({ value }) => value) : [])}
            />
            全选可用资料
          </label>
          <div className="grid gap-2">
            {reviewSources.map(({ value, label }) => (
              <label key={value} className="flex min-h-6 cursor-pointer items-center gap-2">
                <Checkbox
                  name="review-source"
                  value={value}
                  checked={sources.includes(value)}
                  onChange={() => setSources((current) => toggleSelection(current, value))}
                />
                {label}
              </label>
            ))}
            <label className="flex min-h-6 cursor-not-allowed items-center gap-2 text-muted-foreground">
              <Checkbox name="review-source" value="mistakes" disabled /> 错题集（暂无错题）
            </label>
          </div>
        </fieldset>
      </div>
    </section>
  );
}

function BadgeExamples() {
  return (
    <section aria-labelledby="badge-title" className="mb-8">
      <h2 id="badge-title" className="text-lg">Badge 徽标</h2>
      <dl className="mt-3 grid gap-4 rounded-md border border-control-border p-4 text-xs sm:grid-cols-2">
        <div>
          <dt className="mb-2 font-semibold">题型</dt>
          <dd className="flex flex-wrap gap-2">
            <Badge variant="accent">单选题</Badge>
            <Badge>多选题</Badge>
            <Badge>填空题</Badge>
            <Badge>简答题</Badge>
            <Badge>论述题</Badge>
          </dd>
        </div>
        <div>
          <dt className="mb-2 font-semibold">学习状态</dt>
          <dd className="flex flex-wrap gap-2">
            <Badge variant="success">已掌握</Badge>
            <Badge variant="error">待复习</Badge>
          </dd>
        </div>
      </dl>
    </section>
  );
}

function BannerExamples() {
  return (
    <section aria-labelledby="banner-title" className="mb-8">
      <h2 id="banner-title" className="text-lg">Banner 反馈横幅</h2>
      <div className="mt-3 grid gap-2 rounded-md border border-control-border p-4">
        <Banner variant="success">回答正确！网络前缀越长，路由越具体。</Banner>
        <Banner variant="error">第 1 空回答有误。IPv4 地址总长 32 位，/20 前缀留下 12 位主机号。</Banner>
      </div>
    </section>
  );
}

function ReferenceBoxExamples() {
  return (
    <section aria-labelledby="reference-box-title" className="mb-8">
      <h2 id="reference-box-title" className="text-lg">ReferenceBox 参考解析与自评对照框</h2>
      <div className="mt-3 rounded-md border border-control-border p-4">
        <p className="mb-3 text-sm">目的地址同时匹配 /16 和 /24 两条路由，应优先选择哪条？为什么？</p>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <ReferenceBox heading="参考答案">
            <p>选择 /24。两条路由都匹配目的地址时，/24 比 /16 多匹配 8 位，因此 /24 指向的网络更具体。</p>
          </ReferenceBox>
          <ReferenceBox heading="自评对照">
            <dl className="grid gap-2">
              <div>
                <dt className="font-semibold">我的作答</dt>
                <dd>选 /16，因为它覆盖的地址更多。</dd>
              </div>
              <div>
                <dt className="font-semibold">参考答案</dt>
                <dd>选择 /24，因为它的匹配前缀更长。</dd>
              </div>
            </dl>
            <fieldset className="mt-3">
              <legend className="font-semibold">我的自评</legend>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                <label className="flex min-h-6 cursor-pointer items-center gap-2">
                  <Radio name="reference-self-assessment" value="correct" /> 答对
                </label>
                <label className="flex min-h-6 cursor-pointer items-center gap-2">
                  <Radio name="reference-self-assessment" value="incorrect" /> 答错
                </label>
              </div>
            </fieldset>
          </ReferenceBox>
        </div>
      </div>
    </section>
  );
}

const passage = "无分类域间路由选择（CIDR）用网络前缀表示地址块。以 128.14.32.0/20 为例，前 20 位是网络前缀，其余 12 位是主机号。多个连续的 CIDR 地址块可以聚合，路由器在转发时采用最长前缀匹配。";

type TextRange = { start: number; end: number };
type ReadingMark = TextRange & { kind: "highlight" | "underline" };
type ReadingNote = TextRange & { body: string };

// 任一标注的起点或终点都可能改变样式。保留原文顺序，让重叠处同时显示两种标注。
function renderPassage(marks: ReadingMark[]) {
  const boundaries = new Set([0, passage.length]);
  for (const mark of marks) {
    boundaries.add(mark.start);
    boundaries.add(mark.end);
  }
  const offsets = [...boundaries].sort((a, b) => a - b);
  return offsets.slice(0, -1).map((start, index) => {
    const end = offsets[index + 1];
    const covering = marks.filter((mark) => mark.start <= start && end <= mark.end);
    let content: ReactNode = passage.slice(start, end);
    if (covering.some((mark) => mark.kind === "underline")) {
      content = <u className="decoration-brand-accent decoration-2 underline-offset-3">{content}</u>;
    }
    if (covering.some((mark) => mark.kind === "highlight")) {
      content = <mark className="rounded-xs bg-(--amber-200) text-foreground dark:bg-(--amber-dark-highlight)">{content}</mark>;
    }
    return <Fragment key={start}>{content}</Fragment>;
  });
}

function SelectionToolbarExample() {
  const passageRef = useRef<HTMLParagraphElement>(null);
  const [marks, setMarks] = useState<ReadingMark[]>([]);
  const [notes, setNotes] = useState<ReadingNote[]>([]);
  const [draft, setDraft] = useState<ReadingNote | null>(null);
  const [status, setStatus] = useState("");

  async function handleAction(action: SelectionAction, range: Range) {
    const target = passageRef.current;
    if (!target || !target.contains(range.commonAncestorContainer) || range.collapsed) return;

    const text = range.toString();
    setStatus("");
    if (action === "copy") {
      try {
        await navigator.clipboard.writeText(text);
        setStatus("已复制所选原文。");
      } catch {
        setStatus("复制失败，请重新选中原文并使用系统复制。");
      }
      return;
    }

    // 用选区之前的文本长度定位，重复出现的词也能对应到正确位置。
    const before = target.ownerDocument.createRange();
    before.selectNodeContents(target);
    before.setEnd(range.startContainer, range.startOffset);
    const start = before.toString().length;
    const end = start + text.length;
    if (action === "note") {
      if (draft) {
        setStatus("请先保存或取消当前笔记。");
        return;
      }
      setDraft({ start, end, body: "" });
      return;
    }

    setMarks((current) => current.some((mark) => mark.kind === action && mark.start === start && mark.end === end)
      ? current
      : [...current, { kind: action, start, end }]);
  }

  function closeDraft() {
    setDraft(null);
    passageRef.current?.focus({ preventScroll: true });
  }

  return (
    <section aria-labelledby="selection-toolbar-title" className="mb-8">
      <h2 id="selection-toolbar-title" className="text-lg">SelectionToolbar 划词浮动工具栏</h2>
      <div className="mt-3 grid gap-3 rounded-md border border-control-border p-4">
        <p id="selection-instructions" className="text-xs text-muted-foreground">选中下方原文即可标注或复制。使用键盘时，聚焦原文后按 Ctrl+A（Mac 为 ⌘A）选中整段，再按 Tab 进入工具栏。</p>
        <p
          id="selection-passage"
          ref={passageRef}
          tabIndex={0}
          aria-describedby="selection-instructions"
          className="max-w-reader rounded-xs font-serif text-base leading-loose focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent"
        >
          {renderPassage(marks)}
        </p>
        <SelectionToolbar targetRef={passageRef} onAction={handleAction} />
        {draft && (
          <form
            className="grid gap-2 border-t border-control-border pt-3 text-xs"
            onSubmit={(event) => {
              event.preventDefault();
              const body = draft.body.trim();
              if (!body) return;
              setNotes((current) => [...current, { ...draft, body }]);
              closeDraft();
            }}
          >
            <blockquote className="border-l-2 border-brand-accent pl-2 text-muted-foreground">
              {passage.slice(draft.start, draft.end)}
            </blockquote>
            <label htmlFor="selection-note">笔记内容</label>
            <Textarea
              id="selection-note"
              autoFocus
              required
              value={draft.body}
              onChange={(event) => setDraft({ ...draft, body: event.currentTarget.value })}
            />
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={!draft.body.trim()}>保存笔记</Button>
              <Button type="button" variant="secondary" size="sm" onClick={closeDraft}>取消</Button>
            </div>
          </form>
        )}
        {notes.length > 0 && (
          <ul aria-label="已保存的笔记" className="grid gap-3 border-t border-control-border pt-3 text-xs">
            {notes.map((note, index) => (
              <li key={index}>
                <blockquote className="border-l-2 border-brand-accent pl-2 text-muted-foreground">
                  {passage.slice(note.start, note.end)}
                </blockquote>
                <p className="mt-1 whitespace-pre-wrap wrap-anywhere">{note.body}</p>
              </li>
            ))}
          </ul>
        )}
        <p role="status" className="text-xs text-muted-foreground empty:sr-only">{status}</p>
      </div>
    </section>
  );
}

const studyTabs = [
  { value: "workspace", label: "学习工作区", content: "正在学习《路由选择入门》第 1.2 节「最长前缀匹配」。" },
  { value: "library", label: "资料库", content: "《路由选择入门》已关联 2 道配套练习题。" },
  { value: "notes", label: "笔记", content: "目的地址同时匹配 /16 和 /24 时，优先选择前缀更长的 /24。" },
];

function TabsExamples() {
  return (
    <section aria-labelledby="tabs-title" className="mb-8">
      <h2 id="tabs-title" className="text-lg">Tabs 标签页</h2>
      <div className="mt-3 rounded-md border border-control-border p-4 text-sm">
        <Tabs defaultValue="workspace">
          <TabsList aria-label="学习视图">
            {studyTabs.map(({ value, label }) => <TabsTrigger key={value} value={value}>{label}</TabsTrigger>)}
          </TabsList>
          {/* 面板放在同一网格单元，按当前屏宽下最高的内容预留空间。 */}
          <div className="grid">
            {studyTabs.map(({ value, content }) => (
              <TabsContent key={value} value={value} forceMount
                className="col-start-1 row-start-1 data-[state=inactive]:block data-[state=inactive]:invisible"
              >
                <p>{content}</p>
              </TabsContent>
            ))}
          </div>
        </Tabs>
      </div>
    </section>
  );
}

function ProgressExamples() {
  const [mastered, setMastered] = useState(false);
  const pagesRead = 142;
  const totalPages = 318;

  return (
    <section aria-labelledby="progress-title" className="mb-8">
      <h2 id="progress-title" className="text-lg">Progress 进度条</h2>
      <dl className="mt-3 grid gap-4 rounded-md border border-control-border p-4 text-xs sm:grid-cols-2">
        <div>
          <dt id="mastery-label" className="mb-2 font-semibold">章节掌握度</dt>
          <dd className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Progress value={mastered ? 100 : 68} aria-labelledby="mastery-label" />
            <Button type="button" size="xs" variant="secondary" onClick={() => setMastered((current) => !current)}>
              {mastered ? "恢复到 68%" : "标记为已掌握"}
            </Button>
          </dd>
        </div>
        <div>
          <dt className="mb-2 flex flex-wrap items-baseline gap-x-2">
            <span id="reading-progress-label" className="font-semibold">阅读进度</span>
            <span className="text-muted-foreground tabular-nums">已读 {pagesRead} / {totalPages} 页</span>
          </dt>
          <dd>
            <Progress value={pagesRead} max={totalPages} showPercentage={false}
              aria-labelledby="reading-progress-label" className="w-full" />
          </dd>
        </div>
      </dl>
    </section>
  );
}

function PagerExamples() {
  const [page, setPage] = useState(142);
  const [question, setQuestion] = useState(3);

  return (
    <section aria-labelledby="pager-title" className="mb-8">
      <h2 id="pager-title" className="text-lg">Pager 页码分页器</h2>
      <div className="mt-3 grid justify-items-start gap-2.5 rounded-md border border-control-border p-4">
        <Pager page={page} total={318} onPageChange={setPage} />
        <Pager unit="question" page={question} total={18} onPageChange={setQuestion} />
      </div>
    </section>
  );
}

const splitTracks: Record<SplitView, string> = {
  both: "grid-rows-[1fr_1fr] desktop:grid-cols-[minmax(0,52fr)_auto_minmax(0,48fr)]",
  reader: "grid-rows-[1fr_0fr] desktop:grid-cols-[minmax(0,100fr)_auto_minmax(0,0fr)]",
  sidebar: "grid-rows-[0fr_1fr] desktop:grid-cols-[minmax(0,0fr)_auto_minmax(0,100fr)]",
};

function PaneToggleExample() {
  const [view, setView] = useState<SplitView>(() =>
    window.matchMedia("(min-width: 960px)").matches ? "both" : "reader");

  return (
    <section aria-labelledby="split-handle-title" className="mb-8">
      <h2 id="split-handle-title" className="text-lg">PaneToggle 分栏开关</h2>
      <div className={`mt-3 grid grid-cols-[minmax(0,1fr)_auto] overflow-hidden rounded-md border border-control-border
        desktop:h-40 desktop:grid-rows-1 transition-[grid-template-columns,grid-template-rows] duration-normal ease-layout
        motion-reduce:transition-none ${splitTracks[view]}`}>
        <section id="split-reader" aria-labelledby="split-reader-title" inert={view === "sidebar"}
          className="col-start-1 row-start-1 min-h-0 min-w-0 overflow-hidden bg-background">
          <div className="p-4">
            <h3 id="split-reader-title" className="text-xs text-muted-foreground">教材原文</h3>
            <p className="mt-2 font-serif leading-loose">当多条路由匹配同一目的地址时，路由器选择网络前缀最长的一条。</p>
          </div>
        </section>
        <div className="relative col-start-2 row-start-1 row-span-2 grid place-items-center px-1.5 desktop:row-span-1
          before:absolute before:inset-y-0 before:border-s before:border-control-border">
          <PaneToggle view={view} onViewChange={setView} readerId="split-reader" sidebarId="split-sidebar" className="relative" />
        </div>
        <section id="split-sidebar" aria-labelledby="split-sidebar-title" inert={view === "reader"}
          className="col-start-1 row-start-2 min-h-0 min-w-0 overflow-hidden bg-practice-surface desktop:col-start-3 desktop:row-start-1">
          <div className="p-4">
            <h3 id="split-sidebar-title" className="text-xs text-muted-foreground">配套练习</h3>
            <p className="mt-2 text-sm">目的地址同时匹配 /16 和 /24 两条路由，应该选择哪一条？</p>
          </div>
        </section>
      </div>
    </section>
  );
}

export default function App() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));

  useLayoutEffect(() => {
    // 直达组件示例时，浏览器可能在 React 挂载标题前就已尝试定位。
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);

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

        <PaneToggleExample />
        <TabsExamples />
        <ProgressExamples />
        <PagerExamples />
        <SelectionToolbarExample />
        <ReferenceBoxExamples />
        <BannerExamples />
        <BadgeExamples />
        <CheckboxExamples />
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
