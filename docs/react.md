# PageLoop React 开发规范

适用于 `apps/web/src` 和 `packages/ui/src` 中新增或修改的页面、组件、Hook 和状态逻辑。文中的「必须」「禁止」是合并条件。自动检查和人工审查都要通过。已有实现与规范不一致时，按本次改动涉及的行为核对，禁止把旧写法当作新增例外的依据。

先写出一次真实调用，再确定三件事。**谁能修改这份数据？用户操作后能观察到什么？切题、换书或关闭页面后，哪些状态要保留，哪些工作必须停止？** 下面用练习、导入和阅读功能说明判断方法。

## 组件和模块边界

页面、业务组件和公共组件都必须遵守[组件开发规范](component-architecture.md)。先从实际操作划分职责，再按下表安排代码。

| 代码         | 放在哪里                                  | 审查要求                                                                                                                                            |
| ------------ | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 路径配置     | `apps/web/src/config/paths.ts`            | 每个页面都提供 `path` 和 `getHref`。路由匹配使用 `path`，链接和重定向调用 `getHref` 生成地址。                                                      |
| 页面路由     | `apps/web/src/router/`                    | 配置页面与布局，处理未匹配的地址。                                                                                                                  |
| 页面入口     | `apps/web/src/pages/`                     | 页面读取并校验路径参数，解析导航状态，组合各项功能并处理页面出错后的重试。                                                                          |
| 功能组件     | `apps/web/src/features/<功能>/`           | 只在一个功能使用的组件与对应的逻辑放在一起，避免反向依赖页面入口。                                                                                  |
| 公共业务组件 | `apps/web/src/shared/components/`         | 跨功能或跨页面复用的应用组件，例如教材加载和 PDF 摘录预览。可以使用共享逻辑，不能依赖页面、功能内部实现或布局。                                     |
| 学习数据     | `apps/web/src/data/`                      | `state` 管理窗口内的学习状态，`persistence` 负责恢复资料库、订阅变化和自动保存。                                                                    |
| 共享业务逻辑 | `apps/web/src/shared/<业务>/`             | 跨功能复用的函数、类型和常量按业务归类。仅供一个功能使用的逻辑留在该功能目录内。                                                                    |
| 纯业务逻辑   | 对应功能的 `.ts` 文件或已有领域包         | 判分、校验、状态转换能直接传参并断言结果。禁止在 JSX、Effect 和 store 中各写一份规则。见 [updateAnswer](../packages/quiz/src/practice-session.ts)。 |
| 自定义 Hook  | 功能目录内或 `apps/web/src/shared/hooks/` | 跨功能复用时移到 `shared/hooks`。用 `use` 加具体用途命名。需要管理状态或同步外部系统时才使用 Hook。纯计算写普通函数。                               |
| 公共组件     | `packages/ui/src/components/`             | 只处理通用展示和交互。禁止依赖业务页面、学习 store、题库或教材数据结构。按[公共组件规范](ui-components.md)补齐示例。                                |

- 生产源码使用所属包声明的运行时依赖。禁止借用其他包的依赖或用相对路径跨包读取内部源码。跨包使用 `package.json` 的 `exports` 声明的公开入口，例如 `@pageloop/ui/components/button`。新增入口时只在所属包声明，避免用 TypeScript 或 Vite 别名绕过[包边界检查](../tests/workspace-exports.test.ts)。
- [学习状态](../apps/web/src/data/state/study-store.ts)负责更新窗口内的学习记录。[持久化层](../apps/web/src/data/persistence/persistence.ts)校验资料清单和学习记录后通过 `restoreLibrary` 一次装入，再订阅变化。阅读页按需加载当前资料，完成前不开放编辑。异步结果只能替换同一次读库的原条目。只读题库预览在弹窗内加载，关闭时释放，保持资料列表不变。`data/state` 不调用 `data/persistence` 或 `@pageloop/storage`。练习规则从 [`@pageloop/quiz/practice`](../packages/quiz/src/practice.ts) 引入。
- `data` 和 `shared` 不依赖 `pages`、`features` 或 `layouts`。在这些目录中，只有 `shared/components` 内的组件可以引用其他公共业务组件。
- 导入与资料库共用的资料描述放在 [shared/materials](../apps/web/src/shared/materials/)，导入模块不引用资料库页面。练习、笔记和阅读页共用的面板行为放在 [shared/study](../apps/web/src/shared/study/)，PDF 资源与 OCR 放在 [shared/documents](../apps/web/src/shared/documents/)，练习和笔记不引用阅读页内部实现。
- [导入边界规则](../scripts/eslint-import-boundaries.js)检查各工作区包源码里的导入、转发导出、类型引用和动态导入。相对路径、Vite 的 `/src/` 和 `/@fs/` 路径、绝对文件路径和本地文件 URL 都按目标文件所在位置检查。动态导入使用字符串字面量或无插值的模板字符串，保证目标路径可检查。仓库的示例教材和测试数据仍可按相对路径读取。
- 当子组件需要父组件定义的类型时，把双方共用的类型放在功能目录内，例如[作答组件的属性](../apps/web/src/features/practice/answer-props.ts)。`pnpm test` 会[检查生产模块的循环依赖](../tests/module-cycles.test.ts)，包括类型引用、动态导入和 Worker 入口。
- 组件和自定义 Hook 在模块顶层定义。组件用 PascalCase 命名，用 JSX 渲染。项目采用函数组件，实现 `componentDidCatch` 的错误边界除外。禁止在父组件渲染时定义子组件或调用工厂创建组件类型。
- 显示分支涉及不同的交互、订阅或焦点管理时，拆成独立组件，让各分支只管理自己的行为。多个条件交叉时，先为条件命名，再用提前返回或独立分支表达。禁止用嵌套三元表达式组织多步业务流程。
- 提取公共能力前必须能指出实际调用和共同变化的行为。只因 JSX 相似就需要增加多个业务开关时，保留各自实现。文件行数、props 个数和 Hook 个数都不能单独决定拆分。

参考 [React 哲学](https://zh-hans.react.dev/learn/thinking-in-react)、[前端代码质量四原则](https://frontend-fundamentals.com/code-quality/zh-hans/code/)、[Bulletproof React 的组件组织](https://github.com/alan2207/bulletproof-react/blob/master/docs/components-and-styling.md)和 [GitHub Primer 的组件职责](https://primer.style/product/getting-started/react/philosophy/)。

## 渲染和状态归属

遵守 [React 规则](https://zh-hans.react.dev/reference/rules)。相同的 props、state 和 context 必须产生一致的渲染结果。

- 渲染、初始化函数、状态更新函数和 `useMemo` 的计算必须保持纯净。禁止在其中发请求、写存储、操作焦点或调用会写入 store 的操作。禁止原地修改 props、state、store 快照及其嵌套对象，包括对传入数组直接 `sort` 或 `splice`。
- `useState`、`useEffect`、自定义 Hook 和 Zustand Hook 只能在组件或自定义 Hook 顶层调用，放在提前返回之前。禁止在条件、循环、事件或普通工具函数中调用。React 的 [`use` API](https://zh-hans.react.dev/reference/react/use) 有单独的调用规则。
- 一个事实只能有一个可写来源。能从现有输入算出的值在渲染时计算，禁止再用 state 和 Effect 维护副本。允许草稿与已提交内容同时存在，必须定义提交、取消和切换对象时各自如何变化。
- 仅供当前组件使用的交互状态留在本地。兄弟组件共享的状态提升到最近的共同父组件。需要跨页面共享或在切题后保留的学习记录由 [useStudyStore](../apps/web/src/data/state/study-store.ts) 管理。

例如，选项是否勾选可以从当前答案直接得出。下面的副本会让新题先读到旧的选中状态。

```tsx
// 禁止
const [checked, setChecked] = useState(false);
useEffect(() => {
  setChecked(values.includes(optionKey));
}, [values, optionKey]);
```

```tsx
// 多选题按当前答案渲染，在操作时生成新数组
const checked = values.includes(optionKey);
function toggleOption() {
  onChange(checked ? values.filter((value) => value !== optionKey) : [...values, optionKey]);
}
```

实际调用见 [Choices](../apps/web/src/features/practice/objective-answer.tsx)。单选替换答案，多选在事件中生成新数组。参考[选择 State 结构](https://zh-hans.react.dev/learn/choosing-the-state-structure)。

### 业务标识和组件生命周期

- 列表必须用稳定的业务标识作 `key`。允许增删、重排、筛选的列表禁止用位置作标识。禁止用随机数或时间戳强制重挂载。需要重置整个子树时，在负责该生命周期的边界使用业务标识。见[阅读页的错误边界](../apps/web/src/pages/reader-page.tsx)和 [React 状态重置规则](https://zh-hans.react.dev/learn/preserving-and-resetting-state)。
- 练习按小节起始行保存节内页码，按题库原题号保存答案。节内第 2 题可能是题库第 8 题。切题、筛选或回看错题后，提交仍必须写入第 8 题。题号、节内页码和 DOM 中的选项下标禁止混用。
- Zustand 只订阅渲染需要的数据或操作。只需提交操作时使用 `useStudyStore((state) => state.submitAnswer)`。禁止订阅整个 store 后再解构，也禁止用 `getState()` 代替需要随数据更新的订阅。事件中读取即时值或明确的一次性快照可以使用 `getState()`。
- 相同输入下 selector 必须返回稳定的结果。选择多个字段时分开订阅，需要组合对象时可使用 [Zustand 的 useShallow](https://zustand.docs.pmnd.rs/learn/guides/prevent-rerenders-with-use-shallow)。禁止在未处理相等性的 selector 中每次创建新对象或数组。

例如，[阅读页](../apps/web/src/pages/reader-page.tsx)根据教材、小节和节内页码确定当前题目。[练习面板](../apps/web/src/features/reader/workspace/study-panels.tsx)单独订阅作答记录。输入草稿时，阅读页无需重新计算当前题目。

## Props、类型和用户操作

- 每个公开 prop 都必须对应实际场景。独立开关用 `disabled` 等布尔值，互斥模式用联合类型，随模式变化的参数一起收窄。禁止在基础组件内增加 `isPractice` 等业务模式。[Pager](../packages/ui/src/components/pager.tsx) 由页码和总数计算首尾状态，题目文案由页面传入。参见 [Vercel 组件组合指南](https://github.com/vercel-labs/agent-skills/blob/main/skills/composition-patterns/AGENTS.md)。
- 外部输入先校验再使用。禁止用 `any`、双重断言、非空断言或 `@ts-ignore` 掩盖不合法的状态。对可能缺失的题目、选项和 DOM 节点必须处理缺失分支。
- 原生属性只透传给能兑现其行为的元素。同一组 props 只展开一次。内部和外部都需要事件时，明确调用顺序并保留调用方回调。React 19 函数组件直接接收 [`ref` prop](https://zh-hans.react.dev/blog/2024/12/05/react-19#ref-as-a-prop)，类型必须对应实际节点或公开句柄。
- 同一控件在一次挂载期间不得混用或切换受控与非受控模式。受控值由调用方决定，非受控初值只用于初始化。若接口同时支持两种模式，用类型排除冲突组合。下面是可编辑单选控件的接口示例。

```ts
type SelectionProps =
  | { value: string; defaultValue?: never; onValueChange: (value: string) => void }
  | { value?: never; defaultValue?: string; onValueChange?: (value: string) => void };
```

已有控件的类型约束见[字段类型](../packages/ui/src/lib/field-props.ts)和[类型测试](../packages/ui/src/components/field-props.test.ts)。修改接口时，分别验证合法调用能通过类型检查、冲突组合会被拒绝。例如，单选可以传数字，多选需要传字符串数组。

### 复合控件必须验证公开行为

原生 [`select`](https://zh-hans.react.dev/reference/react-dom/components/select) 的 `onChange` 接收事件，[Radix Select](https://www.radix-ui.com/primitives/docs/components/select) 的 `onValueChange` 接收值。封装时必须选定并说明对外接口。可见触发器和表单字段分离时，逐项验证承诺支持的行为。

| 操作                              | 必须观察到的结果                                                                        |
| --------------------------------- | --------------------------------------------------------------------------------------- |
| 用 Tab 进入和离开控件             | 焦点可见，公开的聚焦和失焦回调按约定触发。仅调用隐藏字段的 `focus()` 不能覆盖这条路径。 |
| 用方向键导航、确认，或按 Esc 取消 | 禁用项不可选。确认一次只通知一次，取消保留原值并恢复焦点。                              |
| 调用方拒绝或转换受控更新          | 可见文案、实际选中项及表单提交值与调用方最终传入的值一致。                              |
| 修改 `form` 后重置新表单          | 旧表单不再控制该字段。非受控值恢复默认，受控值遵循调用方，显示与提交值一致。            |

焦点跨越弹窗边界时，检查最终获得焦点的元素。例如，窄屏从教材跳回错题，等[学习抽屉](../apps/web/src/features/reader/workspace/study-tools.tsx)打开后再聚焦题干。[浏览器测试](../apps/web/e2e/mistake-review.spec.ts)同时检查草稿和焦点。

## 事件、Effect 和异步任务

| 触发原因                                     | 代码位置                            | 约束                                                                                                     |
| -------------------------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 输入、点击、提交                             | 事件处理函数                        | 直接调用业务操作。需要阻止默认行为或读取 `event.currentTarget` 时，在第一个 `await` 或延迟回调之前完成。 |
| 答案、题目或筛选条件变化                     | 渲染期间的纯计算                    | 禁止用一串 Effect 推动判题、翻页或更新统计。                                                             |
| 订阅浏览器事件、观察尺寸、连接第三方实例     | `useEffect` 或职责明确的自定义 Hook | 每个 Effect 只管理一个可独立启动和停止的同步过程。                                                       |
| 必须在浏览器绘制前完成的测量、定位或焦点调整 | `useLayoutEffect`                   | 必须能说明延后执行会造成的闪动或交互错误。                                                               |

- 依赖项必须覆盖同步过程用到的响应式值，禁止添加无关依赖来强制重跑 Effect。订阅目标改变时，先解除旧订阅再绑定新目标。通过 ref 查到的节点或表单可能更换，必须验证更换路径。禁止用空依赖、忽略注释或「只运行一次」标记掩盖问题。
- 注册监听和移除监听必须使用同一目标、事件、函数引用和捕获设置。定时器、动画帧、观察器和第三方任务在失效时取消或清理。保持 [StrictMode](../apps/web/src/main.tsx) 开启，重复挂载、清理、再挂载后只能有一份有效订阅。
- ref 用于焦点、滚动、测量或不参与渲染的句柄。禁止用可变的 `ref.current` 驱动显示，禁止手动增删 React 管理的子节点。第三方渲染器可以独占空容器，见 [PDF 画布](../apps/web/src/features/reader/pdf/pdf-page.tsx)。
- 异步操作必须处理失败和过期结果。重选文件、换书、关闭弹窗后，取消不再使用的任务或忽略其结果。成功、失败和 `finally` 都要检查任务是否仍有效。旧任务不得清除新任务的加载状态。见[导入草稿](../apps/web/src/features/import/use-import-draft.ts)及其[并发测试](../apps/web/src/features/import/use-import-draft.test.ts)。
- `memo`、`useMemo` 和 `useCallback` 不承担业务正确性。新增缓存必须指出具体的重复计算、下游引用要求或测量结果。声称性能改善时，提供相同操作前后的测量结果。

参考[你可能不需要 Effect](https://zh-hans.react.dev/learn/you-might-not-need-an-effect)、[响应式 Effect 的生命周期](https://zh-hans.react.dev/learn/lifecycle-of-reactive-effects)和[使用 ref 操作 DOM](https://zh-hans.react.dev/learn/manipulating-the-dom-with-refs)。

## 合并前检查

按[测试规范](testing.md)在能可靠复现问题的最低层验证。修复缺陷时，先确认回归用例因目标断言失败，修复后再跑同一用例。命令在仓库根目录执行。

| 适用范围                   | 必须通过                                             |
| -------------------------- | ---------------------------------------------------- |
| React 改动                 | `pnpm check`、`pnpm build`、`pnpm test`              |
| 新增或修改 TypeScript 测试 | 另跑 `pnpm typecheck`                                |
| 改动浏览器交互或浏览器用例 | 另跑 `pnpm test:e2e`，交互组件用键盘完成一次主要操作 |

`pnpm check` 先运行 `pnpm check:web`，再运行 [Rust 检查](rust.md#自动检查)。前端部分依次运行以下两项检查，任何错误或警告都会导致命令失败。

1. [Biome](../biome.json) 检查全仓格式和代码规范，包括直接给 props 赋值、组件和 Hook 工厂、重复展开属性、延迟访问事件、无效的监听移除等。各工作区包的生产源码还检查所属包的依赖声明。
2. [ESLint](../eslint.config.js) 对 `apps/*/src` 和 `packages/*/src` 下的源码和测试检查导入边界。Web 和 UI 还启用 `eslint-plugin-react-hooks` 官方 `recommended-latest` 预设，检查 Hook 调用顺序、依赖、渲染纯度、ref 访问和 Effect 中的状态更新等。额外启用 `exhaustive-effect-dependencies` 的 `extra-only` 模式，专门检查多余的 Effect 依赖。行内 ESLint 配置无法关闭规则。

两套规则的覆盖范围有交集。Biome 能发现 `try` 块里的 Hook 调用和 `useInsertionEffect` 缺失的依赖，ESLint 能发现异步函数里的 Hook 调用和异步 Effect 回调。直接给 props 赋值和通过别名修改 props 也需要不同的检查。调整规则时用[回归用例](../tests/react-lint.test.ts)验证各自能独立发现的问题。

`pnpm check`、`pnpm lint` 和 `pnpm check:fix` 先执行 Biome，通过后再执行 ESLint。修复第一步的问题后须重跑整个命令。只检查 Hooks 时运行 `pnpm check:hooks`，它会先运行 Biome 的 `useHookAtTopLevel` 和 `useExhaustiveDependencies`，再运行 ESLint。

[编辑器](../scripts/eslint-editor.js)和[终端](../scripts/eslint-formatter.js)共用[诊断合并逻辑](../scripts/eslint-diagnostics.js)。完全相同的 ESLint 提示和能确认是同一问题的 Hooks 提示只显示一次，保留最高严重级别。位置相同但原因不同的提示分别保留。

编辑器使用项目的 `eslint.config.js` 检查未保存的内容。合并后的提示保留主规则的文档链接、另一条规则的名称和不同的快速修复选项。其他语言服务独立发布的提示不受影响。

项目命令使用[原始配置](../eslint.raw.config.js)计算退出码和零警告限制。需要核对未合并的诊断时，运行 `pnpm exec eslint --config ./eslint.raw.config.js --max-warnings 0 --format json "{apps,packages}/*/src/**/*.{js,jsx,ts,tsx}"`。

禁止为通过检查而关闭规则、扩大排除范围、移除断言或跳过测试。

**人工审查必须核对下列适用项。** 发现违反强制条款或缺少验证的行为时，指出具体调用、触发步骤和预期结果，修正后再合并。

- [ ] [组件职责](component-architecture.md#组件职责)清晰，独立流程各自管理生命周期。`packages/ui` 的基础组件不依赖业务数据和应用状态。
- [ ] 每个新增或变更的状态都能指出[唯一写入方](component-architecture.md#状态归属)。切换教材、题目或模式后，草稿和临时界面的保留、重置符合预期。
- [ ] 已核对[可复用的实现](component-architecture.md#组件复用)。新增 prop 有实际调用，互斥参数不能同时传入，组件示例和测试覆盖公开行为。
- [ ] 订阅更换目标和卸载后不会残留。并发操作按相反顺序完成时，旧结果和错误不会覆盖最新操作。
- [ ] 按[交互行为](component-architecture.md#交互行为)核对适用场景。鼠标和键盘都能完成主流程，一次确认只执行一次操作，禁用项无法激活，取消或关闭后最终值和焦点位置正确。样式按 [Tailwind CSS 规范](tailwindcss.md)验收。
- [ ] 测试断言用户能看到的结果或调用方收到的值。交付说明列出实际运行的检查和未验证项，未执行的检查不得标为通过。
