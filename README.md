# PageLoop

对照教材做题，带着错题回到原文。

PageLoop 是为使用教材和配套题库自学的人设计的。读到“最长前缀匹配”时，
左边保留教材，右边显示这一节的练习。做错一道题，可以从题目回到对应段落，
重新读一遍规则，再看看自己错在哪一步。

## 首版功能

第一版计划支持：

- 导入教材和配套题库，在阅读时打开当前章节的练习。
- 对照原文作答，提交后查看参考答案，给自己的答案做判断。
- 复习时重新打开错题，回到对应的教材段落。

## 当前进度

已完成 5.1 教材阅读和 5.2 题库归属核对。接下来按[界面开发计划](docs/ui-development.md)搭建共用布局和标题栏，再开发资料库与学习页。[七个开发阶段与当前进度](docs/development-workflow.md)

## 本地开发

准备 Node.js 22.13.0 或更高版本，以及 pnpm 11.28.5。在仓库根目录运行：

```sh
pnpm install
pnpm dev
```

打开终端显示的本地地址，在首页 `/` 导入 UTF-8 编码的本地 TXT 教材。点击目录中的小节标题可以阅读原文。要查看配套题目，再导入 UTF-8 编码的题库 JSON。[样例教材《路由选择入门》](examples/路由选择入门.txt) · [配套题库](examples/路由选择入门.json)

原有的 `/reader` 地址也可以打开教材阅读页。开发时访问 `/components` 查看公共组件示例。

## 代码结构

要修改首页，从 `apps/web/src/App.tsx` 开始。阅读、答题和数据存储分别有自己的包目录：

- `packages/reader/` 解析 TXT 教材的小节标题与正文。
- `packages/quiz/` 解析题库 JSON，按教材的完整小节标题匹配题目。
- `packages/storage/` 为数据存储预留。
- `packages/ui/` 放公共组件、主题样式和工具函数。新增或修改组件时参考[公共组件开发规范](docs/ui-components.md)。

## 开发检查

在仓库根目录按需运行：

- `pnpm typecheck` 检查 TypeScript 类型，适合在修改代码时运行。
- `pnpm build` 先检查类型，再构建 Web 应用，适合在提交前确认项目能生成生产版本

### 浏览器测试

首次运行前，在仓库根目录安装测试用的 Chromium：

```sh
pnpm exec playwright install chromium
```

运行 `pnpm test:e2e`。浏览器测试覆盖从首页导入样例教材并切换小节的流程，以及 `/components` 示例页中的组件交互。
