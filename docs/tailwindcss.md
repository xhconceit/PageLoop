# PageLoop Tailwind CSS 开发规范

本规范适用于 `apps/web` 的业务页面和 `packages/ui` 的公共组件。项目使用 Tailwind CSS v4。视觉取值查[设计规范](../DESIGN.md)，公共组件的接口、变体和示例按[公共组件规范](ui-components.md)设计。

## 先决定样式写在哪里

| 场景                         | 写法                                                        | 项目示例                                                                  |
| ---------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------- |
| 单个元素的固定样式           | 在 JSX 中直接写 `className`                                 | `className="flex items-center gap-2"`                                     |
| 按条件选样式、合并调用方样式 | 使用项目的 `cn()`，把调用方的 `className` 放在最后          | [Progress](../packages/ui/src/components/progress.tsx)                    |
| 外观、尺寸、形状可以独立变化 | 用 CVA 分离基础样式和变体，特定组合用 `compoundVariants`    | [Button](../packages/ui/src/components/button.tsx)                        |
| 多处共用一组样式，结构各异   | 在功能模块中按用途命名样式常量                              | [阅读区的 readingGutter](../apps/web/src/features/reader/study-styles.ts) |
| 多处共用结构和行为           | 优先复用或提取 React 组件，跨业务场景通用时再放进公共组件库 | [分页器 Pager](../packages/ui/src/components/pager.tsx)                   |
| 多个尺寸相互依赖、选择器复杂 | 在功能模块的 CSS 中定义局部变量和选择器                     | [阅读分栏与恢复手柄](../apps/web/src/features/reader/reader.css)          |

页面安排组件的位置、可用宽度和组件之间的间距。组件管理内部布局、外观和交互反馈。先用已有 props 表达需求，页面特有的布局用 `className` 补充。不要为某个页面单独增加公共组件的 prop，或在各页面重复覆盖同一组内部样式。

例如，练习页希望提交按钮占满一行。按钮已有默认的主色、字号、圆角和内边距，页面只需指定宽度。

```tsx
<Button type="submit" disabled={!hasAnswer} className="w-full">
  提交答案
</Button>;
```

## 编写和组织类名

- 常规布局、排版、间距和颜色优先使用已有工具类。效果相同时优先用 `size-4`、`px-3`、`inset-0` 等简写。同一条件下只保留一种取值，例如在 `p-2 p-4` 中选定一个。不同断点可以分别取值，如 `p-2 md-plus:p-4`。
- 短类名直接写在元素上。较长的样式按布局、尺寸、外观、排版、交互和动效分行，使用 `cn()` 或 CVA 的数组组织。组内排序交给 Biome。按可读性决定何时拆分，不设字符数门槛。
- 判断复用时看这些样式是否出于同一原因一起变化。两处碰巧都有 `flex items-center` 可以各自保留。常量就近定义，跨文件共用时再提取到模块内的样式文件。用 `readingGutter` 这样的名称说明用途，避免 `styles2`、`commonClass`。注释解释设计意图或兼容原因，省略工具类的逐项释义。
- 禁止拼接类名片段。Tailwind 按文本扫描源码，无法从 `text-${result}` 推导出两种结果色。用完整类名做映射，或在条件分支中写出完整类名。已有的完整类名常量可以组合使用。

```tsx
const resultClass = {
  success: "text-success",
  error: "text-error",
};

function AnswerResult({ result }: { result: keyof typeof resultClass }) {
  return <span className={resultClass[result]}>{result === "success" ? "答对" : "答错"}</span>;
}
```

## 选择主题值

先查 [theme.css](../packages/ui/src/styles/theme.css)。间距、字号、圆角、阴影和缓动复用已有档位。设计稿与现有档位略有差异时，按用途选择最合适的一档。例如，练习面板用 `bg-practice-surface`，12px 水平内边距用 `px-3`，14px 字号用 `text-sm`。

| 需要调整的内容     | 处理方式                                                                                                                                                                        |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 业务颜色           | 按用途选 `bg-background`、`text-foreground` 等语义类。禁止在业务代码中直接写颜色值或基础色阶，如 `bg-[#F5F6F8]`、`bg-neutral-100`。                                             |
| 新的颜色用途       | 确认需要独立调色后，从 [palette.css](../packages/ui/src/styles/palette.css) 选取色阶，在 `:root` 和 `.dark` 中分别赋值，通过 `@theme inline` 映射为 `--color-*`。               |
| 深浅色差异         | 常规颜色切换由主题处理。深色下确实需要改变尺寸、圆角或特殊视觉效果时使用 `dark:`，如输入框的 `rounded-md dark:rounded-sm`。                                                     |
| 新的通用档位       | 有独立设计用途或明确复用需求时，在 `@theme` 中沿用同类变量命名。新增字号、缓动等名称时，检查 [cn 的配置](../packages/ui/src/lib/utils.ts)，确保合并时能正确区分同前缀的工具类。 |
| 单个页面的特殊尺寸 | 保留在对应模块。多个尺寸联动时使用局部 CSS 变量和 `calc()`、`clamp()`，避免给全局主题增加一次性档位。                                                                           |

已有工具类能表达的值禁止改写成任意值，例如用 `w-4` 代替 `w-[16px]`。其他任意值遵循 [Biome 配置](../biome.json)中的动效和指定类名例外。不要为了通过检查添加忽略注释、放宽白名单或把静态样式移到 `style`。

## 使用原生 CSS 和运行时数值

- 业务 CSS 与功能代码放在一起。复杂的父子或相邻关系、伪元素、Portal 和第三方 DOM 可以用原生选择器，必要时用 `@apply` 复用主题工具类。不要仅为缩短 JSX 把一串工具类搬进 CSS。
- 多处使用同一个状态选择条件时，可用 `@custom-variant` 命名。业务专用的条件留在模块内，如[练习选项的分隔线](../apps/web/src/features/practice/practice.css)。有稳定复用价值且现有工具类无法表达的样式，再定义为 `@utility`。
- 进度百分比、测量得到的坐标和 [PDF 页面的缩放尺寸](../apps/web/src/features/reader/pdf-page.tsx)可通过 `style` 传入。需要和工具类配合时，只传变化的 CSS 变量，例如进度条用 `--progress-width` 配合 `w-(--progress-width)`。
- 默认不使用 `!important` 和工具类的 `!` 修饰符。先处理冲突来源和样式作用范围。确需覆盖无法控制的第三方样式时，限制到受影响的元素并注明原因。

## 响应式布局

1. 先写无前缀的窄屏样式，宽屏用已有断点覆盖。页面级布局按视口宽度切换，如阅读页通过 `md-plus:` 启用双栏。组件随自身空间变化时优先使用容器查询，如[阅读页脚](../apps/web/src/features/reader/reading-pane.tsx)在 `@container` 内用 `@max-sm:` 缩小分页器。
2. 纯布局变化交给 CSS。新断点在主题中用 `rem` 定义，避免在页面写临时像素断点。JavaScript 也需要据此切换行为时，与 CSS 共用同一断点定义。
3. 优先使用正常文档流、Flex 和 Grid。动态内容避免固定高度。长标题所在的弹性子项按需使用 `min-w-0`，明确选择换行或截断。独立滚动区检查父级能否收缩，按需设置 `min-h-0` 和 `overflow-y-auto`，避免正文把页脚挤出窗口。

## 交互反馈与动效

- 样式跟随真实状态。优先使用 `disabled:`、`checked:`、`aria-pressed:`、`aria-selected:` 或 Radix 提供的 `data-*` 状态。不要为着色添加语义不符的 ARIA 属性。
- 覆盖控件适用的悬停、按下、选中、聚焦和禁用状态。保留清晰可见的 `focus-visible` 反馈，移除原生轮廓时提供等效提示。重要操作在键盘和触屏上也要能发现和执行。
- 禁用时同时阻止实际操作，特别检查 `aria-disabled` 元素的鼠标和键盘行为。成功、错误等反馈保留文字或其他可辨识提示，不能只换颜色。
- 复用主题时长和缓动，明确指定过渡属性，默认避免 `transition-all`。位移优先用 `transform`，显隐优先用 `opacity`。用 `motion-safe:` 或 `motion-reduce:` 处理非必要动画，避免布局跳动或阻碍连续操作。

## 验收改动

- 按影响范围核对浅色、深色、窄屏和桌面布局。改动主题变量时检查其他使用处的文字、边界、焦点和状态。修改断点时在切换前后检查长内容、滚动和关键操作。
- 公共组件同步更新 [`/components` 示例](../packages/ui/src/pages/component-examples.tsx)。交互组件用键盘完成一次主要操作，检查适用的禁用、只读和错误状态。
- 调整扫描范围或移动类名来源时，核对 [Web 样式入口](../apps/web/src/index.css) 的 `@source` 是否仍覆盖共享 UI 包。运行生产构建，在生成的 CSS 或构建后页面中确认目标工具类生效。
- 按[项目验证要求](../AGENTS.md#验证改动)执行构建、测试和代码检查。`pnpm check` 检查类名冲突、原始颜色、任意值和排序。改动浏览器交互或浏览器用例时运行 `pnpm test:e2e`。
