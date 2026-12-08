# PageLoop

## 开发公共组件

- 新增或修改公共组件时，先读 `docs/ui-components.md`。从一个实际的页面调用推导 props，组件放在 `packages/ui/src/components/`。
- 在 `packages/ui/src/pages/examples/` 为每个组件单独编写默认调用和典型用法，由 `packages/ui/src/pages/component-examples.tsx` 统一引用。涉及键盘操作的组件，用键盘完成一次主要操作。
- 调整组件配色时，先在 `packages/ui/src/styles/theme.css` 找用途相同的颜色，再对照 `DESIGN.md` 检查浅色和深色效果。

## 修改题库格式

- 先读 `docs/import/quiz-format.md`。题目的 `section` 使用教材里的完整小节标题，保留编号。
- 用 `examples/路由选择入门.json` 和同名 `.txt` 对照检查。例如，第二题应能对应到教材的“1.2 最长前缀匹配”。

## 验证改动

- 在仓库根目录运行命令。`pnpm build` 检查类型并构建 Web 应用，`pnpm test` 运行单元测试。
- 改动浏览器交互时，运行 `pnpm test:e2e`。
