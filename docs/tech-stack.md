# PageLoop 技术栈

PageLoop 的 Web 和桌面端共用 `apps/web` 的 React 界面，公共组件和主题放在 `packages/ui`。

## 技术清单

| 模块         | 技术选型                                         | 当前状态                                                                                                                                  |
| ------------ | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 工程与构建   | Node.js、pnpm workspace、React、TypeScript、Vite | 已配置。TypeScript 已启用严格模式，Vite 负责开发服务和生产构建。                                                                          |
| 界面与样式   | Tailwind CSS + PageLoop 公共组件库               | 已配置。颜色、字体和间距等主题值集中在 `packages/ui/src/styles`。[设计规范](../DESIGN.md)                                                 |
| 共享业务状态 | Zustand                                          | 已接入。资料库和阅读页共享按最近打开顺序排列的教材列表，每本教材独立记录题库和当前小节。                                                  |
| 页面路由     | React Router（声明式路由）                       | 已接入。`apps/web/src/App.tsx` 配置页面入口和未知地址回退。                                                                               |
| 桌面运行环境 | Tauri 3（Alpha）+ Rust                           | 已配置桌面工程骨架。窗口、开发地址和前端构建产物目录在 `src-tauri/tauri.conf.json` 中配置。[桌面端技术选型](decisions/desktop-runtime.md) |
| 桌面持久化   | SQLite + 应用本地文件目录，由 Rust 层读写        | 已接通桌面命令、保存队列和重启恢复。[数据存储开发规范](storage.md)                                                                        |
| 代码规范     | Biome、ESLint、rustfmt、Clippy                   | 运行 `pnpm check` 检查前端和原生代码。详见 [React 规范](react.md#合并前检查)和 [Rust 规范](rust.md#合并前检查)。                          |
| 自动化测试   | Vitest、Testing Library、Playwright、Cargo       | `pnpm test` 运行前端单元和组件测试，`pnpm test:e2e` 运行浏览器测试，`pnpm test:rust` 运行原生测试。[测试规范](testing.md)                 |

## 界面与数据接入

1. **复用 Zustand。** 正文和练习区共用当前小节。每份教材独立记录题库、标注、笔记和练习进度。按小节起始行记录节内题序，按题库原题号保存草稿、已提交的作答、自动判分或自评结果。仅在单个组件内使用的临时状态继续用 `useState`。
2. **切换教材。** 从资料库 `/` 打开教材时，Zustand 将它移到列表首位。学习页 `/reader/:materialId` 按编号定位教材。直接访问和浏览器前进、后退只切换当前教材，保留最近打开顺序。
3. **桌面持久化。** Rust 将导入的教材和题库复制到应用本地文件目录，在 SQLite 中保存资料清单、阅读位置、作答和自评。前端通过 `packages/storage` 调用 Tauri 命令，启动时只读取资料清单和学习记录，再订阅 Zustand 变化。打开教材时读取原件，解析教材和配套题库并核对学习记录。切换教材或返回资料库时释放旧的解析结果。浏览器预览在内存中保留原件和学习记录，供本次会话重新打开。

各阶段的验收场景见[第 5 阶段开发步骤](feature-development.md)。
