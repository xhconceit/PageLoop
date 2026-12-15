# PageLoop 设计规范

## 阅读与练习

PageLoop 面向边读教材、边做配套练习的学习场景。教材区使用纸面底色，
练习区使用略有区别的面板底色，让学习者一眼分清原文与题目。

桌面端并排呈现教材和练习，为正文保留舒适的行宽。
窄屏优先呈现教材，需要作答时再展开练习。

## 颜色的用途

| 用途         | 用在哪里                     | 浅色模式  | 深色模式                   |
| ------------ | ---------------------------- | --------- | -------------------------- |
| 教材纸面     | 教材正文的阅读背景           | `#FFFFFF` | `#14181F`（`neutral-900`） |
| 练习面板     | 配套题目所在区域的背景       | `#F5F6F8` | `#1C1F25`（`neutral-850`） |
| 正文文字     | 教材段落与题干               | `#14181F` | `#E3E6EB`（`neutral-200`） |
| 次级文字     | 文件格式、题目数量等辅助说明 | `#5B616D` | `#9AA1AE`                  |
| 主按钮底色   | 下一题、提交、保存笔记       | `#B54230` | `#C74B37`                  |
| 墨色按钮     | 导入教材或资料的按钮底色     | `#14181F` | `#252A34`（`neutral-800`） |
| 墨色按钮文字 | 导入按钮的文字               | `#FFFFFF` | `#E3E6EB`（`neutral-200`） |
| 墨色按钮边框 | 导入按钮的轮廓               | 透明      | `#343A47`（`neutral-700`） |
| 朱砂强调     | 当前阅读位置、键盘焦点       | `#B54230` | `#E26D5A`                  |
| 答对反馈     | 自评为“答对”的状态文字或图标 | `#246B4C` | `#5BB98C`                  |
| 答错反馈     | 自评为“答错”的状态文字或图标 | `#B8332A` | `#F0786E`                  |

## 在组件中使用样式

### 使用已有样式

- **正文排版**　教材正文用 `leading-loose` 设置 1.75 倍行高，用 `max-w-2xl` 限制行宽。
- **按钮外观**　用 `variant` 表达操作用途。朱砂色的 `primary` 是默认外观，用于提交、下一题和保存。导入教材用墨色的 `ink`，取消用中性色描边的 `secondary`。删除用 `danger`，浅色模式为浅红底红字，深色模式为暗红底浅色字。工具栏用 `tool`，回到原文用 `link`。
- **切换按钮**　页面通过 `aria-pressed` 传入当前状态，通过 `className` 传入选中样式。例如目录和深色模式共用 `aria-pressed:bg-accent-soft`。
- **按钮形状**　`shape` 默认为圆角矩形 `rect`。关闭按钮用 `variant="tool" shape="circle" size="sm"`，并用 `aria-label="关闭"` 提供操作名称。首页的深色模式按钮用 `variant="secondary" shape="pill" size="xs"`。
- **按钮大小**　浅色和深色共用同一套尺寸。`xs`、`sm`、`md`、`lg` 分别高 28px、30px、34px、40px，默认使用 `md`。小号圆形按钮的直径为 32px。
- **按钮字号**　`xs`、`sm` 按钮用 `text-xxs`（11.5px），`md` 和小号文字链接用 `text-xs`（13px），`lg` 用 `text-sm`（14px）。
- **标准按钮**　默认尺寸的矩形主按钮和导入按钮左右内边距各 14px，使用 `rounded-sm`（8px）和 `font-semibold`（600）。
- **输入与选择**　单行 `Input` 和 `Select` 共用字段样式，浅色模式下高 35px、圆角用 `rounded-md`（10px），深色模式下高 33px、圆角用 `dark:rounded-sm`（8px）。搜索使用 `type="search"`，输入内容与左边缘相距 30px。下拉选择器显示当前选择和下拉箭头，展开时在等宽浮层中列出其余选项。
- **选择器交互**　练习页按原题号跳题，导入弹窗按教材 ID 选取资料。两处都用 [React 原生 select](https://zh-hans.react.dev/reference/react-dom/components/select) 的 `onChange` 读取选项值，保留表单提交和重置行为。单行选择用 [Radix Select](https://www.radix-ui.com/primitives/docs/components/select) 管理菜单键盘导航和焦点，聚焦和按键回调交给可见按钮。多选和多行列表使用原生控件。
- **单选框**　`Radio` 用同一个 `name` 将互斥选项分组，用各自的 `value` 标识选项。练习设置可以用 `defaultChecked` 设置初始值，答题时用 `checked` 和 `onChange` 记录答案。选中时显示朱砂色外圈和中心圆点。把文字与控件放进同一个 `label`，整行都可以点选。[Radix Themes Radio](https://www.radix-ui.com/themes/docs/components/radio)
- **多选框**　`Checkbox` 使用微圆角方框，每个选项都可以独立勾选或取消。同一题的选项共用 `name`，通过各自的 `value` 提交答案。选中时显示勾号。「全选」可用 `indeterminate` 显示横线，表示部分可用项已选。多选题的「至少选一项」由页面按整组答案校验。[React Aria Checkbox](https://react-aria.adobe.com/Checkbox)
- **多行文本域**　`Textarea` 圆角 10px，默认最小高度 76px，可纵向拖动，原生 `rows` 指定初始行数。学习笔记使用 `minRows={3}` 和 `maxRows={6}`，高度随内容在 3–6 行之间调整，超过 6 行时在文本域内滚动。
- **间距**　按主题的 4px 间距单位选类名。例如，四周需要 16px 内边距时用 `p-4`。
- **响应式布局**　默认写窄屏样式。优先用 Tailwind 内置断点，新增断点统一在 [theme.css](packages/ui/src/styles/theme.css) 中按尺寸命名。导入表单用 `xs:` 切换为横排，阅读页用 `md-plus:` 切换为双栏。
- **颜色**　教材区用 `bg-background`，练习区用 `bg-practice-surface`，正文用 `text-foreground`。自评结果保留“答对”“答错”文字，并分别用 `text-success`、`text-error` 着色。

### 题型与学习状态徽标

`Badge` 使用 `span` 展示简短的题型或学习状态。两种用途共用胶囊外形和 `text-xxs` 字号，页面只需指定文案和语义外观。[Radix Themes Badge](https://www.radix-ui.com/themes/docs/components/badge) · [shadcn/ui Badge](https://ui.shadcn.com/docs/components/radix/badge)

| 调用场景                           | Prop       | 类型或取值                              | 是否必填 | 默认行为                                                               |
| ---------------------------------- | ---------- | --------------------------------------- | -------- | ---------------------------------------------------------------------- |
| 显示题型或状态文案                 | `children` | `ReactNode`                             | 是       | 显示传入的内容                                                         |
| 区分普通题型、当前强调项和学习状态 | `variant`  | `neutral`、`accent`、`success`、`error` | 否       | `neutral`。当前强调项用 `accent`，已掌握用 `success`，待复习用 `error` |

### 成功与错误反馈横幅

`Banner` 用一条具体消息说明作答结果。成功时用勾号和松绿色，错误时用叉号和错误色。图标、颜色和默认朗读方式都由 `variant` 决定，页面可以通过原生 `role` 调整朗读优先级。[MUI Alert](https://mui.com/material-ui/react-alert/#accessibility)

| 调用场景               | Prop       | 类型或取值         | 是否必填 | 默认行为                                          |
| ---------------------- | ---------- | ------------------ | -------- | ------------------------------------------------- |
| 标识作答结果           | `variant`  | `success`、`error` | 是       | 成功使用 `role="status"`，错误使用 `role="alert"` |
| 解释结果或指出如何修正 | `children` | `ReactNode`        | 是       | 显示传入的文案，空间不足时自动换行                |

### 分段控件

阅读侧栏和绘图工具选择器共用 `Segments` 和 `Segment`。组负责排列、表面风格（`variant`）、尺寸（`size`）、轮廓形状（`shape`）和选中状态，内部的滑动指示块跟随当前项（首次显示直接对齐，切换时平滑移动，开启“减少动态效果”时直接就位）。同一组内的按钮沿用组的配置。用法参照 Radix ToggleGroup 的单选模式。[分段控件实现](packages/ui/src/components/segments.tsx) · [Radix Toggle Group](https://www.radix-ui.com/primitives/docs/components/toggle-group)

独立使用时，每个 `Segment` 传入 `value`，页面用 `Segments` 的 `value` 和 `onValueChange` 控制当前项，或用 `defaultValue` 只给初始值。组件为选中项设置 `aria-pressed="true"`，再次激活当前项不会取消选中。放在 `TabsList` 内时不传 `value`，由 Radix Tabs 通过 `aria-selected` 标记选中标签。

```tsx
const [tool, setTool] = useState("画笔");

<Segments
  variant="elevated"
  size="sm"
  shape="rect"
  role="group"
  aria-label="绘图工具"
  value={tool}
  onValueChange={setTool}
>
  {["选择", "画笔", "橡皮", "文本"].map((name) => (
    <Segment key={name} value={name}>
      {name}
    </Segment>
  ))}
</Segments>;
```

| 用法           | 配置组合                                                                      | 当前项和操作                                                                               |
| -------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 学习视图标签   | 默认 `variant="solid"`、`size="md"`、`shape="pill"`，可横排或竖排             | Tabs 维护选中标签及面板关联                                                                |
| 阅读侧栏       | `variant="outline"`、`size="sm"`、`shape="rect"`，竖排，浅底与带阴影的选中块  | Tabs 维护选中的「练习」「笔记」或「书架」，上下键切换面板                                  |
| 绘图工具选择器 | `variant="elevated"`、`size="sm"`、`shape="rect"`，横排或竖排，浅朱砂色指示块 | 在「选择」「画笔」「橡皮」「文本」之间切换，页面用 `value` 和 `onValueChange` 记录当前工具 |

### 标签页

每个标签对应同一页面内的一个内容面板。点击标签即可切换，横排用左右方向键，竖排用上下方向键。带轻阴影的选中胶囊随标签移动并调整大小，开启系统的“减少动态效果”后直接就位。Tab 键进入当前内容面板。选中状态、焦点移动和标签与面板的关联沿用 Radix Tabs。[Radix Tabs](https://www.radix-ui.com/primitives/docs/components/tabs) · [shadcn/ui Tabs](https://ui.shadcn.com/docs/components/radix/tabs)

| 调用场景                         | 组件和 Prop                                     | 类型                                   | 是否必填 | 默认行为                                                       |
| -------------------------------- | ----------------------------------------------- | -------------------------------------- | -------- | -------------------------------------------------------------- |
| 指定初始视图或让页面控制当前视图 | `Tabs` 的 `defaultValue` 或 `value`             | `string`                               | 至少一个 | 使用页面给出的标签值                                           |
| 设置标签排列方向                 | `Tabs` 的 `orientation`                         | `"horizontal"` 或 `"vertical"`         | 否       | 默认横排。在根组件设置方向，标签列表、指示器和方向键随之切换。 |
| 切换标签栏表面风格               | `TabsList` 的 `variant`                         | `"solid"`、`"outline"` 或 `"elevated"` | 否       | 默认 `solid`，紧凑侧栏可用 `outline`                           |
| 调整标签栏尺寸档位               | `TabsList` 的 `size`                            | `"sm"` 或 `"md"`                       | 否       | 默认 `md`，紧凑侧栏可用 `sm`                                   |
| 调整标签栏与指示块形状           | `TabsList` 的 `shape`                           | `"pill"` 或 `"rect"`                   | 否       | 默认 `pill`，侧栏和工具栏可用 `rect`                           |
| 响应视图切换                     | `Tabs` 的 `onValueChange`                       | `(value: string) => void`              | 否       | 非受控模式下由组件切换                                         |
| 命名这组视图                     | `TabsList` 的 `aria-label` 或 `aria-labelledby` | `string`                               | 至少一个 | 供读屏识别整组标签                                             |
| 关联标签与内容                   | `TabsTrigger` 和 `TabsContent` 的 `value`       | `string`                               | 是       | 同组内用相同值配对                                             |
| 暂停某个入口                     | `TabsTrigger` 的 `disabled`                     | `boolean`                              | 否       | 默认可选，禁用后方向键跳过该项                                 |

### 进度条

`Progress` 展示学习进度。章节掌握度可以直接传百分数，书架卡片可以传已读页数和总页数。接口沿用 Radix 的 `value` 和 `max`。参照 React Aria 的做法，由组件根据同一组数值计算填充比例和右侧百分比。[Radix Progress](https://www.radix-ui.com/primitives/docs/components/progress) · [React Aria ProgressBar](https://react-aria.adobe.com/ProgressBar#value)

默认尺寸 `md` 的轨道宽 110px、高 6px，右侧间隔 8px 显示 `text-xxs` 读数。资料库列表使用 `sm`，轨道宽 38px、高 3px，右侧间隔 10px 显示 `text-xs`（13px）读数。列宽不足时优先缩短轨道，保留完整读数。

轨道与填充的两端都用全圆角。轨道沿用 `control-border`，填充使用 `brand-accent`。读数使用 `text-muted-foreground`、`font-normal` 和等宽数字，百分比四舍五入到整数。

首次显示时，填充从零延伸到当前进度。数值变化时，从当前宽度平滑过渡到新位置，沿用 `duration-210`（210ms）和 `ease-layout`。百分比和读屏数值随数据立即更新。开启“减少动态效果”时，填充直接就位。

| 调用场景                         | Prop                              | 类型               | 是否必填 | 默认行为                            |
| -------------------------------- | --------------------------------- | ------------------ | -------- | ----------------------------------- |
| 指定当前掌握度或已读页数         | `value`                           | `number`           | 是       | 相对于总量计算进度，从 0 开始       |
| 按教材页数计算阅读进度           | `max`                             | 大于 0 的 `number` | 否       | 默认 100，传入总页数时按页数计算    |
| 紧凑列表或常规进度展示           | `size`                            | `"sm" \| "md"`     | 否       | 默认 `md`，同步设置轨道与读数样式   |
| 页面已有进度文案时隐藏右侧百分比 | `showPercentage`                  | `boolean`          | 否       | 默认 `true`                         |
| 让读屏识别正在展示的进度         | `aria-label` 或 `aria-labelledby` | `string`           | 至少一个 | 传入名称，或引用页面上已有标题的 ID |

书架卡片已显示「已读 142 / 318 页」，填充比例约为 45%。传入 `className="w-full"` 让轨道占满卡片内容区。

```tsx
<Progress aria-label="章节掌握度" value={68} />
<Progress size="sm" value={selectedSectionIndex + 1} max={book.sections.length} aria-label="阅读进度" />
<Progress aria-label="阅读进度" value={142} max={318} showPercentage={false} className="w-full" />
```

### 页码分页器

`Pager` 在一组有序内容中翻到上一项或下一项。页面持有当前位置，在 `onPageChange` 中更新页码和内容。同一页若有多个分页器，可以分别命名导航区域，方便读屏用户区分。[Mantine 受控分页](https://mantine.dev/core/pagination/#controlled) · [MUI 分页无障碍说明](https://mui.com/material-ui/react-pagination/#accessibility)

左右箭头各置于直径 24px 的圆形按钮中，与中间读数间隔 8px，数字使用 `tabular-nums`。Tab 聚焦可用按钮，Enter 或空格翻页。首页禁用向前按钮，末页禁用向后按钮。只有一项或总数为零时，两端都禁用。

| 调用场景                     | Prop                              | 类型                         | 是否必填 | 默认行为                                                  |
| ---------------------------- | --------------------------------- | ---------------------------- | -------- | --------------------------------------------------------- |
| 指定当前位置                 | `page`                            | `number`                     | 是       | 从 1 开始计数                                             |
| 确定可翻阅范围               | `total`                           | `number`                     | 是       | 表示总项数                                                |
| 翻到相邻位置                 | `onPageChange`                    | `(nextPage: number) => void` | 是       | 将目标位置传给页面                                        |
| 自定义翻页按钮、空状态或读数 | `labels`                          | 对象，各字段均可省略         | 否       | 仅覆盖传入的字段，其余沿用默认文案                        |
| 区分同一页面上的导航区域     | `aria-label` 或 `aria-labelledby` | `string`                     | 否       | 默认名称为「分页」。可直接指定名称，或引用页面上的标题 ID |

`labels.previous`、`labels.next` 和 `labels.empty` 均为字符串，默认分别是「上一页」「下一页」「暂无页码」。`labels.status` 的签名为 `(page: number, total: number) => string`，默认返回「当前页 / 总页数 页」，例如「142 / 318 页」。有页时调用 `status`，总数为零时显示 `empty`。

```tsx
<Pager aria-label="教材分页" page={page} total={318} onPageChange={setPage} />

<Pager
  aria-label="练习分页"
  page={question}
  total={18}
  onPageChange={setQuestion}
  labels={{
    previous: "上一题",
    next: "下一题",
    empty: "暂无题目",
    status: (page, total) => `第 ${page} / ${total} 题`,
  }}
/>
```

### 分栏显隐控件

`Expander` 位于两栏的分界处。页面用 `collapsed` 指定哪一栏被收起（`null` 表示两栏都显示），并在 `onCollapsedChange` 中接收新的值，更新两栏布局。

| `collapsed` | 胶囊内的按钮       | 点击结果                                          |
| ----------- | ------------------ | ------------------------------------------------- |
| `null`      | 上方为 ‹，下方为 › | 点 ‹ 收起左栏（`left`），点 › 收起右栏（`right`） |
| `left`      | › 占满胶囊内部     | 回到 `null`，恢复双栏                             |
| `right`     | ‹ 占满胶囊内部     | 回到 `null`，恢复双栏                             |

胶囊使用 1px 边框、全圆角和轻阴影，内边距和双按钮间距均为 4px。两栏都显示时胶囊为 28 × 70px，两个按钮各宽 18px；收起一栏时胶囊放大为 38 × 76px，单个恢复按钮占满胶囊内部，箭头由 14px 放大到 16px。悬停时用 `accent-soft` 底色和 `brand-accent` 箭头，切换使用 420ms 的阻尼弹簧过渡（`ease-spring`，快速起步、约 3.8% 轻微过冲后平滑回落），开启“减少动态效果”时直接就位。

箭头使用原生按钮，Tab 可聚焦，Enter 或空格可激活。两栏都显示时的按钮分别命名为「向左收起」「向右收起」，两侧的单按钮按箭头方向命名为「向右恢复双栏」或「向左恢复双栏」。[Radix Themes Icon Button](https://www.radix-ui.com/themes/docs/components/icon-button)

| 调用场景         | Prop                | 类型                                        | 是否必填 | 默认行为                                                                    |
| ---------------- | ------------------- | ------------------------------------------- | -------- | --------------------------------------------------------------------------- |
| 指定收起的一栏   | `collapsed`         | `"left"`、`"right"` 或 `null`               | 是       | `null` 显示双栏，按上表显示按钮                                             |
| 响应收起或恢复   | `onCollapsedChange` | `(collapsed: ExpanderSide \| null) => void` | 是       | 收起时传入对应一栏，恢复时传入 `null`                                       |
| 关联两栏面板     | `controls`          | `{ left?: string; right?: string }`         | 否       | 传入两栏元素的 `id` 后，收起和恢复某一栏的按钮通过 `aria-controls` 指向该栏 |
| 区分多组分栏控件 | `aria-label`        | `string`                                    | 否       | 默认「分栏显隐控件」                                                        |
| 定位胶囊         | `className`         | `string`                                    | 否       | 样式类附加到外层容器                                                        |

```tsx
import { useState } from "react";
import { Expander, type ExpanderSide } from "@pageloop/ui/components/expander";

function ExpanderExample() {
  const [collapsed, setCollapsed] = useState<ExpanderSide | null>(null);
  return (
    <Expander
      collapsed={collapsed}
      onCollapsedChange={setCollapsed}
      controls={{ left: "reader-panel", right: "practice-panel" }}
    />
  );
}
```

### 模态弹窗

[Dialog](packages/ui/src/components/dialog.tsx) 用于需要暂时中断当前操作的表单和提示。沿用 [Radix Dialog](https://www.radix-ui.com/primitives/docs/components/dialog) 的焦点管理、键盘交互和标题关联。默认调用和受控表单见[弹窗示例](packages/ui/src/pages/examples/dialog.tsx)，可在 `/components#dialog-title` 操作。

| 组件                           | 属性                                  | 用途与默认行为                                                                                           |
| ------------------------------ | ------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Dialog                         | `open`、`defaultOpen`、`onOpenChange` | 默认关闭。由调用方控制时，配合使用 `open` 和 `onOpenChange`。                                            |
| DialogTrigger、DialogClose     | `asChild`、`disabled`                 | 默认渲染按钮。组合 Button 时使用 `asChild`，为纯图标操作提供可读名称。                                   |
| DialogContent                  | `size`                                | 默认 `md`（最大宽度 512px），`sm`（最大宽度 448px）适合短表单。四周至少留 16px，内容超高时在弹窗内滚动。 |
| DialogHeader、DialogFooter     | `children`、`className`               | 头部纵向排列标题与说明，底部操作靠右排列，窄屏允许换行。                                                 |
| DialogTitle、DialogDescription | `children`、`asChild`                 | 每个弹窗提供标题。省略说明时，给 DialogContent 传入 `aria-describedby={undefined}`。                     |

DialogContent 内置 Portal 和遮罩。遮罩使用 `bg-overlay`，弹窗使用 `bg-background`、`rounded-xl` 和 `shadow-lg`。开关动画使用 210ms 淡入淡出和缩放，开启减少动态效果后直接切换。

Tab 和 Shift+Tab 在弹窗内循环。Esc 或点击遮罩默认关闭弹窗，焦点返回触发器。需要保留输入时，可在 `onEscapeKeyDown` 或 `onPointerDownOutside` 调用 `preventDefault()`。取消按钮使用 DialogClose，异步提交由业务层在保存成功后关闭。

### 定义共用样式

- **定义位置**　先检查 `packages/ui/src/styles/theme.css`。已有定义可以复用，需要新增的字号、圆角和阴影放在 `@theme` 中。
- **变量命名**　沿用同类变量的前缀。字号按尺寸从 `text-xxs` 到 `text-5xl` 命名，使用 `--text-*`，圆角用 `--radius-*`，阴影用 `--shadow-*`。
  同类数值按等级命名，如 `--shadow-sm`。行高沿用 Tailwind 从紧到松的五档命名，数值按 PageLoop 设计稿定义。容器最大宽度优先使用 Tailwind 内置尺寸，如 `max-w-md`、`max-w-lg` 和 `max-w-2xl`。
- **颜色用途**　从 `palette.css` 选取色阶变量，在 `theme.css` 的 `:root` 和 `.dark` 中为同一用途分别赋值，再通过 `@theme inline` 映射为 `--color-*`。
  例如，练习面板的 `--practice-surface` 映射为 `--color-practice-surface`，组件使用 `bg-practice-surface`。

## 字体与排版

字体族统一在 [theme.css](packages/ui/src/styles/theme.css) 的 `@theme` 中定义。页面按文字用途选用 Tailwind 类，字号和字重按下表单独选择。

- **界面文字**默认继承应用布局的 `font-sans`。导航、按钮、表单、练习和笔记优先使用 Noto Sans SC，缺少时回退到苹方、微软雅黑或系统无衬线字体。
- **资料库展示标题**使用 `font-display`，包括资料库标题、空状态欢迎标题和最近学习等区块标题。优先使用 Songti SC，缺少时回退到 Noto Serif CJK SC、思源宋体或系统衬线字体。
- **教材正文和书籍封面**使用 `font-serif`，优先使用 Noto Serif SC，可回退到思源宋体或系统宋体。
- **代码、网段和需要等宽对齐的数字**使用 `font-mono`，优先使用 `ui-monospace`，例如 `192.168.1.0/24`、`/16` 和 `/24`。

| 文字用途                   | 字号                    | 字重       | 行高或排版要求                                                             |
| -------------------------- | ----------------------- | ---------- | -------------------------------------------------------------------------- |
| 空资料库欢迎标题           | `text-5xl`（29–39px）   | 600        | `font-display`，行高 1.3，字间距 0.015em，字号随视口宽度按 2.8vw 缩放      |
| 空资料库引导说明和格式提示 | `text-md` / `text-xxs`  | 400        | `leading-relaxed`（1.55）                                                  |
| 资料库主标题               | `text-3xl`（26px）      | 600        | `font-display`，`leading-tight`（1.3）                                     |
| 最近学习的小节标题         | `text-4xl`（26–34px）   | 600        | `font-display`，行高 1.4，字号随视口宽度按 2.5vw 缩放，最多两行            |
| 资料库分区标题             | `text-xl`（20px）       | 600        | `font-display`，`leading-snug`（1.4）                                      |
| 其他页面主标题             | 20–24px                 | 650 或 700 | `leading-tight`（1.3）                                                     |
| 标题下方的说明文字         | 13px                    | 400        | `leading-normal`（1.5）                                                    |
| 教材章节标题               | 17–18px                 | 600 或 650 | `leading-snug`（1.4）                                                      |
| 教材正文                   | 默认 16px，可调 14–20px | 400        | 标准档用 `text-md`，各档共用 `leading-loose`、`tracking-wide`、`mt-2.5`    |
| 作答输入框                 | `text-md`（1rem）       | 400        | 保留默认 16px 字号，避免移动浏览器聚焦时自动放大。                         |
| 题干                       | `text-md` / `text-lg`   | 600        | `sm` 起使用 `text-lg`，行高 `leading-relaxed`                              |
| 选项                       | `text-sm` / `text-md`   | 400 或 500 | `sm` 起使用 `text-md`，行高 `leading-normal`                               |
| 单行输入框、下拉框         | `text-xs`（13px）       | 400        | 浅色与深色共用，基本内边距用 `px-3`                                        |
| 文本域                     | `text-xs`（13px）       | 400        | 默认用 `leading-relaxed`（1.55），自动高度用 `leading-5`（20px）按整行伸缩 |
| 导航、工具栏、元信息       | 12–13px                 | 500 或 600 | `leading-snug`（1.4）                                                      |
| 题型徽标、格式提示、页码   | 11–11.5px               | 600        | 数字使用等宽数字样式 `tabular-nums`                                        |

## 间距与留白

| 使用位置       | 测量范围                                     | 取值         |
| -------------- | -------------------------------------------- | ------------ |
| 图标与徽标     | 图标到相邻文字的距离，或徽标边缘到文字的内距 | 4px 或 6px   |
| 选项与按钮组   | 选项字母到文字的距离，或同组按钮之间的距离   | 8px          |
| 列表与练习选项 | 相邻列表项或相邻选项之间的垂直距离           | 10px 或 12px |
| 卡片与侧边目录 | 题目卡片、笔记卡片或侧边目录边缘到内容的内距 | 14px 或 16px |
| 书架与弹窗     | 书架卡片之间的距离，或弹窗内容区的内距       | 20px 或 24px |
| 阅读页与资料库 | 阅读分栏的内侧留白，或资料库页面的外侧留白   | 28–40px      |

顶栏高度使用 48px 或 52px，适用于全局导航栏和阅读工具栏。
桌面双栏中，教材区占 52%，练习区占 48%；教材正文最大行宽为 672px。

## 圆角规范

| 圆角档位             | 适用组件                                   | 圆角半径                      |
| -------------------- | ------------------------------------------ | ----------------------------- |
| 微圆角 XS            | 划词高亮、多选题复选框                     | 3–5px                         |
| 小圆角 SM            | 工具栏按钮、书架封面、下拉菜单项           | 6–8px                         |
| 中圆角 MD            | 答题选项卡片、输入框、答案解析框、目录浮层 | 9–10px                        |
| 大圆角 LG            | 资料库书籍卡片、笔记卡片                   | 12–14px                       |
| 超大圆角 XL          | 应用窗口外框、导入资料弹窗、添加笔记弹窗   | 16–18px                       |
| 全圆角 Pill / Circle | 状态徽标、专注模式收起手柄、单选圆点       | 胶囊和正圆均用 `rounded-full` |

## 阴影与层级

### 阴影

| 用途     | 适用组件与状态                       | 阴影尺寸（水平偏移、垂直偏移、模糊半径） |
| -------- | ------------------------------------ | ---------------------------------------- |
| 轻阴影   | 书架卡片                             | 默认 `0 2px 9px`，悬停时 `0 3px 12px`    |
| 浮层阴影 | 目录菜单、字号调节面板               | `0 7px 24px`                             |
| 弹窗阴影 | 导入资料弹窗、添加笔记弹窗、窗口框架 | `0 15px 50px` 或 `0 15px 64px`           |

### 堆叠顺序

| 从后到前   | 适用组件                         | z-index |
| ---------- | -------------------------------- | ------- |
| 基础内容   | 教材正文、练习卡片、分割线       | 1–2     |
| 顶栏与手柄 | 顶部导航栏、专注模式收起手柄     | 10–20   |
| 页面浮层   | 下拉菜单、字号调节面板           | 40      |
| 模态层     | 遮罩与弹窗，弹窗内容位于遮罩前方 | 100     |

## 动效与过渡

| 使用场景                 | 界面变化                                         | 持续时间  | 缓动曲线                      |
| ------------------------ | ------------------------------------------------ | --------- | ----------------------------- |
| 控件状态变化             | 按钮悬停、选项卡片切换状态时，边框或底色平滑过渡 | 160–180ms | `ease`                        |
| 分栏展开与收起、弹窗出现 | 阅读与练习分栏展开或收起；弹窗淡入并缩放         | 210ms     | `cubic-bezier(.22,.75,.25,1)` |

## 图标与线条规范

### 图标

所有界面图标统一通过 `@pageloop/ui/components/icon` 的 `Icon` 组件使用，外部业务模块不直接引入第三方图标库。默认使用圆头圆角线性描边，继承父级文字颜色，`strokeWidth` 默认为 1.5。未传 `aria-label` 或 `aria-labelledby` 时自动设 `aria-hidden="true"`，传入后自动切为 `role="img"`。

- 尺寸档位：`sm` 14px（搜索框、分页与收起箭头）、`md` 16px（默认，工具栏与按钮内图标）、`lg` 20px 与 `xl` 24px（空状态与上传区域）。
- 线性图标的描边宽度默认 1.5px（可在 1.5–1.75px 间微调），线端和转角均使用圆角。

### 边框与分隔线

| 线型 | 适用位置                                   | 线宽         |
| ---- | ------------------------------------------ | ------------ |
| 实线 | 面板分割线、卡片外框、答题选项和输入框边框 | 1px          |
| 虚线 | 导入资料拖拽区、次级分隔线和占位提示       | 1px 或 1.5px |

## 交互态与响应式断点

### 交互态

- **键盘焦点**　按钮使用 2px 外环，与边缘间隔 2px。输入框、下拉和文本域聚焦时，边框变为朱砂色，并显示宽 3px、透明度 14% 的同色外环。深色模式使用珊瑚朱砂色。
- **字段错误与锁定**　`aria-invalid="true"` 或原生表单验证报错后，字段以红色显示。错误说明可用 `aria-describedby` 关联。禁用字段使用无边框的 `bg-field-disabled` 实心灰底与 `text-field-disabled-foreground` 灰字；只读字段（`readOnly`）使用 `bg-practice-surface` 浅底、实线 `border-control-border` 边框与正常正文色，保留可读、复制与聚焦能力。
- **禁用状态**：提交条件尚未满足的按钮、尚未解锁的操作项使用 `opacity: 0.45`，
  并禁用对应操作。

### 响应式断点

自定义断点与 Tailwind 的 `sm`、`md`、`lg`、`xl`、`2xl` 一样使用 `rem`。下表按浏览器默认字号 16px 换算。宽度前缀从该值开始生效，加 `max-` 则在低于该值时生效。

| 视口宽度前缀 | 起始宽度 | 用途                                                         |
| ------------ | -------: | ------------------------------------------------------------ |
| `xs:`        |    441px | 资料卡操作允许同排，导入表单横排，资料列表增加标题列宽       |
| `md-plus:`   |    960px | 教材和练习按 52% 与 48% 双栏显示，低于该宽度时用抽屉打开练习 |

- **阅读区**　工具栏和页脚各自按可用宽度布局。低于 384px 时用 `@max-sm:` 隐藏教材图标、缩小分页器并精简按钮文字，页脚低于 320px 时用 `@max-xs:` 隐藏笔记图标。
- **空资料库**　容器达到 512px 时用 `@lg:` 将插图和说明并排。低于 576px 时用 `@max-xl:` 将插图宽度限制为 160px，给说明留足空间。
- **笔记弹窗**　底部提示和操作按钮按可用空间自然换行，取消和保存按钮始终同排。
- **视口高度**　高度不超过 384px 时用 `[@media(height<=24rem)]:` 缩小笔记弹窗和空状态的间距。
- **练习抽屉**　论述题输入框随练习区可用高度使用 `h-18`、`h-28`、`h-40` 三档，空间充足时按 7 行显示。视口宽度至少 480px 且高度不超过 400px 时，将提交按钮放在输入框旁。
