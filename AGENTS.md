# PageLoop

## 编写 Rust 代码

- 修改 `src-tauri/` 下的源码、构建脚本、依赖或测试前，先读 [Rust 开发规范](docs/rust.md)。先明确模块职责、数据所有权、执行线程、错误处理与资源释放。涉及持久化时同时遵守数据存储开发规范。
- 交付前按 [Rust 合并前检查](docs/rust.md#合并前检查)逐项核对。禁止通过忽略诊断、降低规则级别或削弱测试绕过检查。

## 开发数据存储

- 修改学习记录、自动保存、恢复、桌面存储命令或数据库前，先读[数据存储开发规范](docs/storage.md)。明确稳定标识、事务边界、重复请求、并发冲突和恢复失败的处理方式，按规范的分步验收检查。
- 开发备份导出、整库恢复、回退或修改其依赖的格式和迁移逻辑前，先读[数据备份与恢复开发规范](docs/backup-restore.md)。明确快照范围、旧请求失效条件、切换生效点和中断后的启动行为。用隔离资料库完成对应阶段的恢复演练。

## 编写 React 代码

- 新增或修改页面、组件、自定义 Hook 或 Zustand 状态时，先读 [React 开发规范](docs/react.md)和[组件开发规范](docs/component-architecture.md)。从实际调用确定组件职责、状态归属、可复用的实现、交互结果和副作用的清理方式。
- 交付前按[合并前检查](docs/react.md#合并前检查)逐项核对本次改动。禁止通过忽略诊断、放宽类型或削弱测试绕过检查。

## 编写界面样式

- 新增或修改页面、公共组件的样式或主题时，先读 [Tailwind CSS 规范](docs/tailwindcss.md)。复用已有组件和主题，使用构建时可扫描的完整类名。

## 开发公共组件

- 新增或修改公共组件时，先读[公共组件规范](docs/ui-components.md)。从一个实际的页面调用推导 props，组件放在 `packages/ui/src/components/`。
- 在 `packages/ui/src/pages/examples/` 为每个组件单独编写默认调用和典型用法，由 `packages/ui/src/pages/component-examples.tsx` 统一引用。涉及键盘操作的组件，用键盘完成一次主要操作。
- 调整组件配色时，先在 `packages/ui/src/styles/theme.css` 找用途相同的颜色，再对照 `DESIGN.md` 检查浅色和深色效果。

## 修改题库格式

- 先读 `docs/import/quiz-format.md`。题目的 `section` 使用教材里的完整小节标题，保留编号。
- 用 `examples/路由选择入门.json` 和同名 `.txt` 对照检查。例如，第二题应能对应到教材的“1.2 最长前缀匹配”。

## 验证改动

- 编写或修改测试前，先读 [测试规范](docs/testing.md)。在能可靠复现问题的最低一层验证目标行为。修复缺陷时，确认用例在修复前因目标断言失败，修复后通过。
- 在仓库根目录运行 `pnpm build` 检查生产源码类型并构建 Web 应用，运行 `pnpm test` 执行单元与组件测试。新增或修改 TypeScript 测试时，再运行 `pnpm typecheck` 检查测试代码的类型。
- 运行 `pnpm check` 检查前端和 Rust 的格式与代码规范。修改 Rust 时另跑 `pnpm test:rust` 和 `cargo build --locked --manifest-path src-tauri/Cargo.toml`。
- 改动浏览器交互或浏览器用例时，运行 `pnpm test:e2e`。
