# PageLoop 技术栈

PageLoop 的 Web 和桌面端共用 `apps/web` 的 React 界面，公共组件和主题放在 `packages/ui`。

## 技术清单

| 模块         | 技术选型                                         | 当前状态                                                                                                                                  |
| ------------ | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 工程与构建   | Node.js、pnpm workspace、React、TypeScript、Vite | 已配置。TypeScript 已启用严格模式，Vite 负责开发服务和生产构建。                                                                          |
| 界面与样式   | Tailwind CSS + PageLoop 公共组件库               | 已配置。颜色、字体和间距等主题值集中在 `packages/ui/src/styles`。[设计规范](../DESIGN.md)                                                 |
| 共享业务状态 | Zustand                                          | 已接入。阅读页共享教材、题库和当前小节。                                                                                                  |
| 页面路由     | React Router（声明式路由）                       | 已接入。`apps/web/src/App.tsx` 配置页面入口和未知地址回退。                                                                               |
| 桌面运行环境 | Tauri 3（Alpha）+ Rust                           | 已配置桌面工程骨架。窗口、开发地址和前端构建产物目录在 `src-tauri/tauri.conf.json` 中配置。[桌面端技术选型](decisions/desktop-runtime.md) |
| 桌面持久化   | SQLite + 应用本地文件目录，由 Rust 层读写        | 已初始化数据库并实现教材保存。Tauri 命令与前端存取接口尚待接入。                                                                          |
| 代码规范     | Biome                                            | 已配置。运行 `pnpm check` 检查格式和代码规范。                                                                                            |
| 自动化测试   | Vitest、Testing Library、Playwright              | 已配置。`pnpm test` 运行单元和组件测试，`pnpm test:e2e` 运行浏览器测试。[测试规范](testing.md)                                            |

## 界面与数据接入

1. **复用 Zustand。** 由 Zustand 管理已导入的教材、题库和当前小节。正文和练习区读取同一个当前小节，本节题目从题库中筛选。5.4–5.5 再按题管理作答和自评。仅在单个组件内使用的临时状态继续用 `useState`。
2. **调整首页路由。** 按[界面开发计划](ui-development.md)将资料库接到 `/`，学习页使用 `/reader`，组件示例使用 `/components`。
3. **5.6 实现桌面持久化。** Rust 将导入的教材和题库复制到应用本地文件目录，在 SQLite 中保存资料清单、阅读位置、作答和自评。前端通过 `packages/storage` 调用 Tauri 命令，重新打开应用时将恢复的学习记录载入 Zustand。

各阶段的验收场景见[第 5 阶段开发步骤](feature-development.md)。
