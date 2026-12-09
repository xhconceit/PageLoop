# 基础 UI 组件生成规范

## 先判断是否属于基础组件

设计 props 前，先判断**换一个业务场景后，组件能否用同一套接口完成相同的展示或交互**。例如，`Radio` 在答题页可以选答案，在设置页可以选主题。它负责从一组选项中选一项，选项的含义和选中后的动作由页面决定。这类跨场景通用的组件可以收录到基础组件包和展示页。

如果一个界面的内容结构和操作顺序取决于具体业务流程，就在对应的功能模块组合已有基础组件。例如，「参考解析与自评对照框」（`ReferenceBox`）需要对照学生作答与参考答案，再让学生选择「答对」或「答错」。这属于答题后的自评流程，应由练习页面组织答案内容，并用 `Radio` 收集自评。

## 基础组件命名

优先用一个能看出用途的英文单词命名基础组件。例如，`Pager` 用于翻页，`Expander` 用于展开或收起面板。单个词容易产生歧义时，再加必要的限定词。

## 设计前如何参考成熟组件库

先从页面里挑一个具体用例，带着同一个问题看不同组件库的官方文档。先看调用示例，弄清页面需要传什么、组件替页面处理了什么。再查 API 表核对取值和默认值。遇到样式或交互上的疑问，顺着示例看源码，重点看相关 class 放在哪里，以及禁用、键盘操作和焦点如何处理。

例如，设计工具栏的「关闭」按钮时，可以比较各个库怎样表达「只有图标、小号、圆形」这三个要求。

- shadcn/ui 在同一个 `Button` 上用 `size="icon-sm"` 选择小号图标按钮，圆角示例通过 `rounded-full` 控制轮廓。[shadcn/ui Button](https://ui.shadcn.com/docs/components/radix/button)
- Radix Themes 提供专门的 `IconButton`，用 `size` 选择大小，用 `radius` 选择圆角。其示例说明纯图标按钮需要通过 `aria-label` 或 `aria-labelledby` 提供可读名称。[Radix Themes Icon Button](https://www.radix-ui.com/themes/docs/components/icon-button)

把参考做法放回 PageLoop 的场景检验。「关闭」要小号圆形，「深色模式」要特小号胶囊形，两者都可能单独调整大小。因此这里让文字和图标按钮共用 `size`，轮廓单独交给 `shape`，纯图标操作保留可读名称。设计其他组件时，也把参考链接、打算采用的做法和本项目的选用理由写在一起，再据此确定 props。

## 实现前如何确定 props

先写出页面准备怎样使用组件，再问自己，**页面需要传入什么信息，组件才能正确呈现或响应？** 用 Button 举例，「提交答案」需要显示文案，能否提交取决于答案是否填写。工具栏里的「关闭」需要显示图标，点击后由页面关闭面板。

1. **找出内容和动作。** 文案、图标都由调用方提供，用 `children` 就能表达两者。提交和关闭各自要做什么由页面决定，表单提交沿用 `type="submit"`，关闭操作传 `onClick`。
2. **确定状态由谁掌握。** 页面知道答案是否已填写，因此由页面计算 `disabled={!hasAnswer}`。按钮只消费这个结果。悬停和键盘焦点由浏览器处理，焦点环颜色由主题决定，这些细节留在组件内部。
3. **比较哪些差异可以独立变化。** 拿两个场景试换一个条件。把关闭按钮放大，工具用途和圆形轮廓都可以保留，于是大小值得单独设为 `size`。同样大小的圆形按钮也可以用于删除，变化的是操作提示，对应 `variant`。轮廓可以独立选择，对应 `shape`。
4. **确定取值、类型和默认值。** 互斥的选择用一组命名值，例如 `shape` 取 `rect`、`circle` 或 `pill`。是或否的选择用布尔值，例如 `disabled`。优先沿用原生属性及其类型。对自定义 prop，省略时有合理行为就设默认值。组件必须从调用方获得的信息才设为必填。

用拟好的接口写出调用示例，检查每个传入值能否对应到一个具体需求。下面的提交按钮沿用默认的 `primary`、`md` 和 `rect`。关闭按钮只传它需要改变的配置，并用 `aria-label` 给图标提供可读名称。[Button 实现](../packages/ui/src/components/button.tsx)

```tsx
<Button type="submit" disabled={!hasAnswer}>提交答案</Button>

<Button type="button" variant="tool" size="sm" shape="circle" aria-label="关闭" onClick={onClose}>
  ×
</Button>
```

为其他基础组件设计接口时，把结论记成一张 props 表，每行说明**调用场景、prop 名、类型或可选值、是否必填、默认行为**。如果一项配置的值总能从另一项推导出来，例如按钮高度已由 `size` 决定，就由组件计算或套用相应样式。

### 基础组件的 props 要通用，业务状态和文案由调用方传入

Prop 名称和取值应描述组件自身的内容、状态和操作。调用方持有业务状态，将它转换为组件需要的值，并通过回调处理业务动作。组件可以提供通用默认文案，并允许调用方按场景传入按钮名称、状态提示、空状态文案和无障碍名称。

例如，练习页面把当前题号和题目总数传给 `Pager` 的 `page` 和 `total`，在 `onPageChange` 中切题。分页器根据这两个数决定首尾按钮是否禁用。默认的「上一页」「下一页」可直接用于普通分页。练习页面通过 `labels` 提供「上一题」「下一题」「暂无题目」和题号格式，教材页面通过 `aria-label` 指定「教材分页」。两个场景共用同一套 props，无需增加业务模式枚举。[Pager 调用示例](../packages/ui/src/pages/examples/pager.tsx)

## 如何给 class 分类

确定 props 后，逐条判断**这条样式在什么条件下需要改变**。所有配置都共用的放进基础样式，再按布局、基础外观、动效、焦点和禁用反馈分行。随某个 prop 改变的样式放在该 prop 的对应取值下。下表以 Button 为例。

| 类别 | 判断依据 | Button 中的 class 示例 |
| --- | --- | --- |
| 基础布局 | 各种按钮都要让内容居中 | `inline-flex items-center justify-center` |
| 基础外观 | 各种按钮共用的边框宽度、字体和默认字重 | `border font-sans font-semibold` |
| 动效 | 颜色变化使用相同过渡，并尊重减少动态效果的偏好 | `transition-colors`、`motion-reduce:transition-none` |
| 共用交互状态 | 任何外观获得键盘焦点或被禁用时，都给出相同反馈 | `focus-visible:outline-2`、`button-disabled:opacity-45` |
| 外观 `variant` | 换一种操作用途，底色、文字色或悬停反馈随之改变 | `primary` 使用 `bg-primary` 和 `button-enabled:hover:bg-primary-hover` |
| 尺寸 `size` | 改变大小时，高度、内边距和字号一起调整 | `md` 使用 `h-8.5 px-3.5 text-xs` |
| 形状 `shape` | 改变轮廓时，圆角或宽高比随之改变 | `circle` 使用 `aspect-square rounded-circle px-0` |
| 特定组合 | 一条规则只在多个条件同时满足时成立 | 仅 `sm` 的圆形按钮需要 `size-8`，写进 `compoundVariants` |

同样是左右内边距，`px-3.5` 给中号按钮留出文字空间，归到 `size.md`。`px-0` 去掉圆形按钮多余的留白，归到 `shape.circle`。其他组件也按自己的变化条件分组。页面专用的样式通过 `className` 传入，组件用 `cn(buttonVariants({ variant, size, shape }), className)` 合并，把调用方的样式放在最后。[Button 实现](../packages/ui/src/components/button.tsx)

### 圆角、字号和间距优先使用主题变量

写组件样式前，先在主题里查找符合用途的档位。有合适的主题变量时，直接使用对应的 Tailwind 类，避免在组件里用 `[...px]` 或内联样式写死像素值。设计稿与主题档位有轻微差异时，按组件用途选档。例如，设计稿里的 9px 输入框圆角属于中圆角，浅色用 `rounded-md`（10px），深色用 `dark:rounded-sm`（8px）。[主题定义](../packages/ui/src/styles/theme.css)

- **字号**按文字用途选 `text-xs`（13px）、`text-sm`（14px）等类，同时沿用该档位的默认行高和字重。
- **间距**按主题的 `--spacing`（4px）选类。例如，8px 的元素间距用 `gap-2`，12px 的左右内边距用 `px-3`。

### 如何决定是否新增颜色变量

先按用途在主题中查找已有颜色，再用浅色和深色模式检查效果。设计稿的色值与现有颜色略有差异时，只要用途一致、文字可读、状态仍能分辨，就复用已有颜色。例如，Input 的常态底色使用 `bg-background`，只读和禁用底色使用 `bg-field-disabled`。设计稿中略有差异的深灰色仍属于常态背景，可以随页面背景一起调色。[主题定义](../packages/ui/src/styles/theme.css)

当某个用途需要独立调色时，再为它增加语义变量，并优先从现有色板选择浅色和深色的取值。只有现有色阶无法满足明确的视觉需求，例如相邻状态需要更大的对比度，才扩展色板，并说明新色阶解决了什么问题。[项目色板](../packages/ui/src/styles/palette.css) · [设计规范](../DESIGN.md)

## 表单字段的错误提示

对有校验提示的表单字段，在字段下方预留提示所需的空间。提示显示或隐藏时，下方内容应保持原位。Input、Select 和 Textarea 的示例始终渲染提示文案，校验通过时用 `invisible` 隐藏。这样即使文案在窄屏上换行，也能保留实际占用的高度。字段仅在出错时通过 `aria-describedby` 关联这条提示。[Input 示例](../packages/ui/src/pages/examples/input.tsx) · [Select 示例](../packages/ui/src/pages/examples/select.tsx) · [Textarea 示例](../packages/ui/src/pages/examples/textarea.tsx)

验收时，在桌面和窄屏下依次触发错误、修正输入、再次触发错误，确认提示正确切换，且下一字段或下一段内容的纵向位置始终一致。

## 示例与验收

每个基础组件的示例放在 `packages/ui/src/pages/examples/` 下的同名文件中，由展示页统一引用。[组件展示页](../packages/ui/src/pages/component-examples.tsx)

**组件示例页的每个预览只展示组件本身。** 保留演示其状态和交互所需的子组件、文案与反馈。使用该组件的页面布局留在实际调用页面。例如，Expander 示例的每格只放一个胶囊，按 `position` 展示中间的双按钮和两侧各自占满胶囊的单按钮，左右面板由调用页面渲染。[Expander 示例](../packages/ui/src/pages/examples/expander.tsx)

### 基础组件示例表规范

**每个示例格只放一个组件实例，不同的 prop 状态用行和列展开对照。** 例如，Checkbox 按 `checked` 和 `indeterminate` 的组合分行，按 `disabled` 的取值分列，每格只放一个多选框。复合组件按整体计为一个实例，例如一组 Tabs 包含其标签和面板。[Checkbox 示例](../packages/ui/src/pages/examples/checkbox.tsx)

**每个组件按自己的公开 props 决定示例表的行和列。** 先读组件的类型和默认值，写出一个默认调用，再选择调用方需要比较的配置。配置列的表头直接使用 prop 名，例如 `variant`、`shape` 和 `readOnly`。复合组件标明 prop 归属，例如 `TabsList.variant`。可枚举的组合直接铺在表里，打开页面就能对照。连续数值选有意义的边界和中间值，例如 `Pager` 分别展示首页、中间页、末页、仅一项和空数据。[Pager 示例](../packages/ui/src/pages/examples/pager.tsx)

**同一个 prop 分成多列展示时，使用两行表头。** 第一行只写一次实际 prop 名，横跨该组所有列。第二行每列只写对应的取值或状态。没有子列的表头跨两行。例如，Button 的 `size` 横跨四列，下方依次是 `xs`、`sm`、`md`、`lg`。[Button 示例](../packages/ui/src/pages/examples/button.tsx)

**按多个 prop 的组合分行时，每个 prop 单独占一列。** 单元格显示该行传给组件的实际值，省略的可选 prop 显示为 `undefined`。例如，Select 的列表单选和列表多选都传入 `size={3}`，两行的 `multiple` 列分别显示 `false` 和 `true`。[Select 示例](../packages/ui/src/pages/examples/select.tsx)

**同一列中连续相同的 prop 值共用一个单元格。** 每列独立计算 `rowSpan`，遇到不同值就开始新的单元格。例如，Select 的 `multiple` 列在前两行共用 `false`，`size` 列在后两行共用 `3`。交互改变 prop 值时，按当前值重新计算跨度。

从下表选取适用于当前组件的规则，其余对照项根据该组件的用法确定。

| 对照项 | 展示规则 |
| --- | --- |
| 外观 | 按外观分组，每种外观只建一组。 |
| 方向与形状 | 在每个外观组内按支持的方向、形状分行。形状的每个取值都要有可见示例。例如，Button 分别展示 `rect`、`pill`、`circle`。支持横排和竖排时，每种外观都要展示两个方向。 |
| 尺寸 | 有多种预设尺寸时，默认按列展示全部取值。只有一种尺寸时，直接展示默认示例。 |
| 整个组件禁用 | 组件本身支持 `disabled` 时设置禁用列。每种外观与方向的组合保留一个默认尺寸的禁用示例，同组的形状行共用这个示例。没有方向选项时，每种外观保留一个即可。 |
| 逐项禁用 | 子项支持 `disabled` 时，以子项的 prop 名作为分组表头，例如 `TabsTrigger.disabled`。子列用 `none`、`some`、`all` 表示该行示例中没有、部分或全部子项被禁用。每种外观与方向的组合都展示这三种状态。 |
| 操作 | 表中每个样本都使用可操作的真实组件，不用 `inert`、`aria-hidden` 或 `role="img"` 做静态预览。样本各自保存状态，初始值对应所在行和列的配置，禁用项保持不可操作。同一行的多个样本共用一个 prop 值时（如 Pager 的 `page`），操作任一样本都更新该行和左侧的 prop 值列。表中有多个同类组件时，用 `aria-label` 区分，例如「分栏显隐控件 第 1 行」。 |

例如，`Segments` 负责外观和方向，`Segment` 接收 `disabled`。示例按组的三种外观分组，横排和竖排各占一行，每行比较分段项均可用、部分分段项禁用和全部分段项禁用。表中每组都可以直接点击或用键盘切换选中项，禁用项保持不可选。[Segments 示例](../packages/ui/src/pages/examples/segments.tsx)

### 组件 Props 说明表规范

每个基础组件在示例表下方使用 `PropsTable` 列出该组件的公开 props，包含组件自身显式声明的 props，以及组件实现或规范依赖的关键原生与无障碍属性（如 `disabled`、`readOnly`、`aria-label`、`className`）。[PropsTable 实现](../packages/ui/src/pages/examples/shared/props-table.tsx)

表格固定使用 `Prop`、`类型`、`必填`、`默认值`、`说明` 五列。复合组件在 `Prop` 列用 `子组件.prop` 标注归属（例如 `TabsList.variant`、`Segment.disabled`），并按子组件分组；其余通过 `ComponentProps` 或底层原语透传的属性在表格下方附一行说明。

### 示例文案与验收

表单用简短的字段名、选项和校验提示。分页器的页码、进度条的百分比随组件展示。省去额外的点击次数、提交次数，以及只用于切换表格配置的开关。教材正文、具体题目和答案解析留在业务页面。

检查浅色、深色和窄屏下的显示效果。对交互组件，用鼠标和键盘完成一次主要操作，并验证适用的禁用、只读或错误状态。从仓库根目录运行 `pnpm build` 检查类型与生产构建，运行 `pnpm test` 检查单元测试。涉及浏览器交互时，用 `pnpm test:e2e` 运行已配置的浏览器用例。

## 如何描述生成需求

> 我需要一个【组件名称】，会用在【具体场景】。请先查成熟组件库如何处理同一场景，给出官方出处和选用理由。再从场景推导 props，说明页面要传什么、为什么需要传，以及哪些行为由组件自己处理。给出 props 表和典型调用，确定接口后，按共用样式、props 和交互状态组织 class，再实现组件。
