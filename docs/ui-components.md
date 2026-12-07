# 公共组件开发规范

## 组件放在哪里

- 可跨页面复用的控件放在 `packages/ui/src/components/`。文件名用小写短横线，组件名用 PascalCase，使用具名导出。例如 `button.tsx` 导出 `Button`，页面从 `@pageloop/ui/components/button` 导入。
- 采用 shadcn/ui 组件时，按 UI 包的别名配置放置源码，再将生成的样式对齐项目主题。[shadcn/ui 配置](../packages/ui/components.json)
- 页面负责组合控件、管理业务状态和执行操作。例如 Button 提供点击入口，资料库负责选择文件和导入教材。业务代码放在 `apps/web/src/features/` 下对应的功能目录。

## 接口怎么定

- 优先使用语义对应的原生元素。执行操作用 `button`，跳转用带 `href` 的 `a`。Props 从对应元素的 `React.ComponentProps` 扩展，让调用方可以传入 `className`、事件和 `aria-*` 属性。Button 用作普通操作时传 `type="button"`，用于表单提交时传 `type="submit"`。
- 按组件的实际用途提供选项。以 Button 为例，`variant` 管外观，`size` 管大小，`shape` 管形状，三者可以独立组合。默认的 `primary`、`md`、`rect` 在调用时可以省略。
- 页面持有的状态通过 props 传入。切换按钮用 `aria-pressed` 表达开关状态，用 `onClick` 更新状态。页面通过 `className` 指定选中后的外观。普通操作按钮省略 `aria-pressed`。

下面是页面使用 Button 的例子。`dark` 和 `toggleTheme` 由页面提供。

```tsx
<Button
  type="button"
  variant="secondary"
  shape="pill"
  size="xs"
  aria-pressed={dark}
  onClick={toggleTheme}
  className="aria-pressed:bg-accent-soft aria-pressed:text-brand-accent"
>
  深色模式
</Button>
```

## 样式怎么写

- 优先使用主题已有的类，如 `bg-primary`、`text-xs`、`rounded-sm`、`duration-fast`。字号类已包含默认行高和字重，需要强调时再加 `font-semibold` 等覆盖类。新增共用值放在 [theme.css](../packages/ui/src/styles/theme.css)，颜色和排版的取值见[设计规范](../DESIGN.md)。
- 按职责组织类名。基础类写布局、字体和共用交互，外观类写颜色与边框，尺寸类写高度、间距与字号，形状类写圆角和宽高比。多个选项可以用 `cva` 组合，特定组合才需要的样式写入 `compoundVariants`。可参考 [Button 实现](../packages/ui/src/components/button.tsx)。
- 使用 UI 包内配置好的 `cn`，将调用方的 `className` 放在最后，例如 `cn(buttonVariants({ variant, size, shape }), className)`。新增自定义字号或圆角后，检查调用方能否覆盖同类样式。字号还应能和文字颜色一起使用。遇到误合并时，更新 [cn 配置](../packages/ui/src/lib/utils.ts)。
- Button 的浅色与深色共用高度、内边距、字号和圆角，通过主题颜色呈现外观变化。悬停使用主题反馈色，键盘焦点使用可见外环，按住按钮时沿用悬停外观。

## 示例与验证

- 在[首页示例](../apps/web/src/App.tsx)展示有代表性的外观、形状和尺寸。同一组尺寸使用相同文案，方便比较。悬停、焦点和切换状态通过实际操作体验。
- 用鼠标和键盘各走一遍主要操作。纯图标按钮通过 `aria-label` 提供操作名称。用 Tab 检查焦点是否可见，并确认禁用的控件无法激活。支持 `asChild` 时也检查最终元素，例如链接保留 `href`，可以用 Enter 跳转。
- 从仓库根目录运行 `pnpm build` 检查类型和生产构建，运行 `pnpm test` 检查单元测试。浏览器用例通过 `pnpm test:e2e` 运行，当前覆盖首页加载。对容易回归的交互补对应的用例。涉及主题或布局的改动，再切换浅深主题、缩窄窗口检查实际效果。
