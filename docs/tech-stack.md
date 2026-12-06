# PageLoop 技术栈

PageLoop 的界面工程位于 `apps/web`，共享样式放在 `packages/ui`。
桌面端选用 Rust + Tauri 3（Alpha），沿用现有的 React 和 TypeScript 界面。
目前前端可在浏览器中运行，Tauri 桌面入口待接入。选型理由见[桌面端技术选型](decisions/desktop-runtime.md)。

## 界面与样式

- **React 和 TypeScript** 用于编写界面组件，应用入口是 `apps/web/src/main.tsx`。
- **Tailwind CSS** 用于编写组件样式。颜色、字体、间距等共用值集中在 `packages/ui/src/styles`，使用规则见 [设计规范](../DESIGN.md)。

## 开发与测试

- **Node.js 和 pnpm** 用于运行开发命令和管理依赖。项目通过 pnpm workspace 管理 `apps/` 下的应用和 `packages/` 下的共享包。
- **Vite** 用于启动本地开发服务和构建前端。
- **Vitest** 已配置为单元测试工具，运行命令是 `pnpm test`。
- **Playwright** 用于浏览器测试。当前用例会打开首页，检查页面标题和 React 挂载节点。


