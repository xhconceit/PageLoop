# 循页 PageLoop

[![MIT 许可证](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

对照教材做题，带着错题回到原文。

循页是一款专注于教材阅读与配套练习的本地学习工具。

左边阅读教材，右边完成练习。遇到错题时，
可以回到对应的教材原文，重新理解知识点并完成订正。

## 主要功能

- 支持 PDF、EPUB、DOCX 和 TXT 教材。
- 支持单选、多选、填空、简答和论述五种题型。
- 支持自动判分、自评和错题回看。
- 支持高亮、下划线、读书笔记和图片摘录。
- 支持本地文字识别（OCR）。
- 支持学习记录自动保存。

## 首版功能

第一版计划支持：

- 导入教材和配套题库，在阅读时打开当前章节的练习。
- 对照原文作答，提交后查看参考答案，给自己的答案做判断。
- 复习时重新打开错题，回到对应的教材段落。

## 当前进度

已完成 5.1–5.7。资料库支持按练习进度筛选、按名称或掌握比例排序，可从最近学习继续草稿、订正错题或打开教材笔记。学习页支持分栏阅读、划词标注和记笔记。客观题自动判分，简答题和论述题由学习者自评。

**桌面端**把教材和题库副本、阅读位置、作答草稿、判分、标注和已确认的笔记保存在本机。重启后可继续学习和回看错题。**浏览器预览**仅保留本次会话，刷新后会清空学习记录。[界面开发计划](docs/ui-development.md) · [七个开发阶段与当前进度](docs/development-workflow.md)

## 本地开发

准备 Node.js 22.13.0 或更高版本，以及 pnpm 11.28.5。在仓库根目录运行：

```sh
pnpm install
pnpm dev
```

要体验持久化，安装 Rust 和 Tauri 所需的系统依赖后，在仓库根目录单独运行 `pnpm exec tauri dev`。桌面窗口默认以 1200 × 800 打开，超出屏幕工作区时自动缩小。宽度达到 960 像素时可并排阅读和做题。标题栏提示「已自动保存」表示最新记录已提交。若保存失败，可保留输入并重试。遇到版本冲突时，先复制未保存的内容，再重开应用核对最新记录。

**桌面资料库**　应用只使用当前应用数据目录下的 `library/`，不自动查找或迁移其他位置的资料库。当前数据库版本为 5。遇到旧版资料库时，应用会停止读写并保留原文件。目录说明见[资料库位置](docs/storage.md#资料库位置)。

在浏览器预览中打开终端显示的本地地址，在首页 `/` 点击「导入学习资料」或按 Ctrl+O（Mac 用 ⌘O）。选择或拖入一份教材和可选的 JSON 题库。核对小节数或页数、题数和题型后点击「开始学习」。资料名称留空时沿用教材标题。文件在本地解析。也可复用已导入的教材和题库，新资料独立记录进度。点击「下载题库模板」可获得五种题型的 JSON 示例。

《路由选择入门》提供四种样例，均可搭配[简答题库](examples/路由选择入门.json)或[混合题库](examples/路由选择入门-混合题库.json)。自制题库见[题库格式](docs/import/quiz-format.md)。

| 教材                               | 阅读方式                                                                                                         |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| [PDF](examples/路由选择入门.pdf)   | 支持已解锁的文字版、扫描版和混排 PDF。保留原页图文，按页翻阅。点击缩放比例可选 75%、适宽（100%）、150% 或 200%。 |
| [DOCX](examples/路由选择入门.docx) | 识别 Word 标题样式和编号小节，按段落重排文字与内嵌图片，表格转为文本。                                           |
| [EPUB](examples/路由选择入门.epub) | 按书中指定的阅读顺序显示章节和插图。支持未加密的纯图书籍。                                                       |
| [TXT](examples/路由选择入门.txt)   | 使用 UTF-8 编码，每个小节标题单独一行，例如「1.1 默认路由」。                                                    |

在学习页点击「目录」切换页码或小节。轻点教材底部的左右箭头翻一页或一节，按住可连续翻阅，松开或移出按钮即停。

在书页上用手指左滑到下一页或下一节，右滑返回。把指针放在教材正文或页边留白上，用触控板双指左右滑动或鼠标横向滚动也能翻页，一次滑动只翻一页或一节。上下滚动仍可阅读当前页，PDF 放大后横滚可平移查看原页。

鼠标可按住扫描页或正文空白处左右拖动，松开翻页。从文字上拖动仍可选字。

在 PDF「原版阅读」和「适合整页」中，打开顶部的「原版」或「整页」菜单，在「翻页效果」里选择「平移」（两页一起移动，默认）、「覆盖」（新页滑入，旧页不动）或「无动画」。横滑和底部箭头使用同一设置，本机会记住选择。开启系统的「减少动态效果」后直接切页，关闭后恢复所选效果。

在 Mac 桌面端，双指停在触控板上时书页停在当前位置。慢拖约四成页宽后松手，或快速轻扫即可翻页。短滑或明显往回拉后松手会回到原页，抬指后的惯性不会继续翻页。

DOCX、EPUB 和 TXT 用「Aa」调整字号。点击 DOCX 或 EPUB 插图可查看大图、放大至 400% 或识别图中文字。图片从教材内读取，单张展开上限 16 MiB，支持常见位图和基础静态 SVG。外链图片、复杂 Word 绘图和出版方的固定版式可能无法还原。

在 PDF 工具栏点「原版」旁的下拉箭头，选择 **原版阅读、适合整页或文字重排**。前两种保留图文和框选功能，可开启「夜间纸张」反转明暗。查看彩色图表时可以关闭。切换显示方式保留当前页码，显示偏好在本机记忆，原版缩放和重排字号分别保存。

文字重排只显示文字，随窗口宽度换行。有文字层的页面可直接标注和记摘录。没有文字层时在本机识别当前页，可取消、重试或复制结果，也可记整页笔记。识别结果仅缓存在内存中。查看插图、公式和原始版面时点「文字」切回原版。从图片笔记跳到原文时会自动显示原页。

**AI 提示词**　在「导入学习资料」的「配套题库」下，或尚未添加题库的练习面板里，打开[AI 出题提示词](examples/PageLoop-AI出题提示词.txt)。复制后和教材一起交给 AI，可以另写题量、题型和出题范围。将返回的 JSON 保存为 UTF-8 编码的 `.json` 文件，再导入 PageLoop。

在练习题或错题详情里打开[AI 答题提示词](examples/PageLoop-AI答题提示词.txt)。提交前和重答时，提示词只带本题、选项或空位以及当次试答，请 AI 引导思考。提交后和回看错题时，提示词会带上已提交的作答和题库提供的答案、解析与摘录，请 AI 对照讲解。复制前可预览全部内容。PageLoop 不会向 AI 服务发送数据，AI 的回复也不会改写判分和学习记录。

**题库关联**　同一份[题库](docs/import/quiz-format.md)可混用三种方式。导入时自动按每题的 `section` 归类。

- 填教材的完整小节标题，如 `"section": "1.2 最长前缀匹配"`，题目会跟随该小节。
- 填 PDF 阅读器底部的页码，如 `"section": "第 2 页"`，扫描页也能关联。已关联的题目可点「回到教材原文」定位摘录，无法唯一匹配摘录时回到页首或节首。
- 填自定义章节名，如 `"section": "上册 · 知识点总结"`。未找到或有多处匹配的标题会按原名分组，显示为「独立练习」。翻书时保留当前练习，切换独立章节时保留阅读位置。切回有关联的章节即可继续跟随教材。

练习区顶部可选择有题的页或小节，用箭头切换题目。题目较多时，点击题干上方的题号直接跳转。

- 单选、多选和填空题点击「提交答案」后自动判分。多选须选全且不多选。填空题答错时会标出具体空位，点击「重新作答」只需修改答错的空。答对后可查看解析并继续下一题。
- 简答题和论述题点击「提交并对照参考答案」后自评答对或答错。论述题默认提供七行输入框，可拖高、分段作答并查看实时字数。切换题目时会保留各题草稿。点击「再练一次」可修改作答。所有题型取消重答都会保留上次提交的记录。

练习区顶部按本节或本页显示题序。「题库第几题」沿用导入顺序，可用它跳题。底部「全书已掌握」合计自动判对和自评答对的题数，资料库另列已作答的题数。末题答对后可以继续补做。全部答对且没有重答草稿时显示「本组练习已完成」，从资料库可点击「回顾练习」重新查看答案。

在「错题回看」中打开一道题，可对照最近作答、历史作答和参考答案。已关联教材的题目还可点击「回看原文」，从教材页脚返回原题重答。订正正确后该题移出错题列表。

如果已有作答或草稿，新题库通过校验后会提示受影响的记录。确认更换才会清空这本教材的练习记录，阅读进度和笔记会保留。取消更换、校验失败或重新选择文件名和题目内容均未变的原题库时，练习记录也会保留。

选中正文后可以高亮、加下划线或记摘录笔记。再次选中相同文字可取消标记或编辑笔记，也可以直接点击文中的笔记图标。底部「记笔记」用于记录整页或整节心得。

写到一半按 Esc、点关闭或点到弹窗外，草稿会留在当前窗口。重新打开同一处笔记，或到这本书的「读书笔记」点「继续草稿」，都能接着写。「取消」会丢弃这次修改，已保存的原文不受影响。退出或刷新前请保存笔记，只有已确认的笔记才会写入桌面资料库。

**PDF 图片摘录**　在阅读工具栏点「框选」，拖动选择图片、公式或文字区域，或点「整页」。也可用方向键移动选框、Shift + 方向键调整大小、回车确认、Esc 取消。在弹窗里可以直接「保存摘录」，也可以补充笔记。点击页边气泡编辑，或从笔记面板跳回原图。

**本地文字识别**　在 PDF 图片摘录或插图大图中点「识别文字」。简体中文和英文模型随应用分发，点击后在本机运行，可取消。PDF 的结果会追加到笔记草稿，核对后保存。DOCX 和 EPUB 的识别结果可全选复制，关闭大图后清空。识别不会改写教材、生成全书文字层或改变已有题目和标注的位置。

宽屏下点击分隔线上的箭头收起或恢复任一栏，用右侧工具栏切换练习和笔记。窄屏下点击底部「练习」或「笔记」打开抽屉，按 Esc 关闭。

「读书笔记」列出当前教材的全部笔记。点「编辑」可直接修改其他小节的笔记，正文保持在原处。点「跳到原文」可定位并短暂强调当时的摘录，整节笔记则回到小节开头。跨节查看笔记后切回练习，会恢复之前的节内阅读位置、题目、草稿和作答进度。主动用目录或翻节按钮换节后，已关联教材的练习跟随新小节。

桌面端启动时只读取资料清单和学习记录。打开教材、预览题库或更换题库时，应用才会读取并解析对应的文件。切换教材、返回资料库或结束预览后，应用会释放不再使用的教材和题库，再次打开时重新解析并恢复学习进度。尚未保存的内容会保留到保存成功。单份资料读取失败时，可以重试或返回资料库打开其他教材。

每份教材独立记住上次阅读的小节或 PDF 页，以及页内横向、纵向的相对位置。回到资料库再继续阅读，或在桌面端重启后打开教材，可接着上次的位置读。调整窗口、字号或 PDF 缩放后，落点可能略有变化。主动切换小节或翻页时从头开始。

只有一份资料时，「最近学习」汇总阅读位置、作答和掌握进度、笔记数。导入第二份后显示「全部资料」。单击一行可预览这本书的阅读位置和配套文件。预览不改变最近学习顺序。双击或按 Enter 打开，优先继续作答草稿或待订正的题目。向下滚动后，可在顶部打开当前选中的教材、练习或笔记。重名资料的编号与导入时复用文件的编号一致。

选中教材后，点击资料卡右上角的「移除教材」，核对名称和配套题库后确认。移除会清除这本教材的配套题库、阅读进度、标注、笔记、作答记录和草稿，无法撤销。其他教材和电脑上的原始文件会保留。

桌面端保存移除或更换题库的操作后，会直接删除资料库中已无引用的教材和题库副本。多份资料共用同一文件时，直到最后一份资料不再使用它，应用才会删除该副本。若检测到文件被改写或无法确认归属，应用会[保留文件](docs/storage.md#副本写入与删除)。

按 Ctrl+F（Mac 用 ⌘F）搜索书名或文件名，用上下方向键选书。列表可按掌握比例排序，全部答对且没有重答草稿的资料归入「全部掌握」，其余归入「仍需练习」。从学习页返回会恢复本次会话中的搜索、筛选、排序与列表位置。新导入资料后优先显示新书。

从上方资料卡可直接阅读、查看笔记或更换这本书的题库。还没有笔记或配套题库时也能打开笔记面板。在「当前教材配套文件」点击题库即可核对题目和小节。

阅读地址 `/reader/:materialId` 按当前资料库内的编号定位。后退、前进和直接访问会打开对应教材，保留最近打开顺序。缺少编号、编号无效或教材已移除时回到资料库。访问 `/components` 查看公共组件示例。

遇到页面加载或显示异常，可以按「重试页面」。如果整个应用界面出错，按「重试应用」。这两种重试都会保留当前学习会话。桌面端如提示学习记录尚未保存，请再检查保存结果。浏览器预览中直接刷新窗口会清空本次会话。

## 代码结构

开发页面和组件时，先按[组件开发规范](docs/component-architecture.md)划分职责、确定状态归属、选择复用方式并明确交互行为。组件、Hook 和共享状态的实现遵循 [React 开发规范](docs/react.md)。提交前按[合并前检查](docs/react.md#合并前检查)逐项核对。

[`apps/web/src/pages/`](apps/web/src/pages/) 集中放置三个页面入口，分别是[资料库](apps/web/src/pages/library-page.tsx)、[阅读页](apps/web/src/pages/reader-page.tsx)和[组件示例页](apps/web/src/pages/examples-page.tsx)。[`apps/web/src/features/`](apps/web/src/features/) 按功能组织业务组件和 Hook。

[路径配置](apps/web/src/config/paths.ts)统一定义页面地址。[路由表](apps/web/src/router/app-routes.tsx)用 `paths.reader.path` 匹配阅读页，导入和资料库用 `paths.reader.getHref(id)` 生成阅读地址。

[资料库页面](apps/web/src/pages/library-page.tsx)在有教材时显示 [MaterialCatalog](apps/web/src/features/library/material-catalog.tsx)，由它把列表中选中的教材交给详情卡。

- [`library/catalog/`](apps/web/src/features/library/catalog/) 管理资料列表、搜索、筛选、排序和键盘选择。
- [`library/details/`](apps/web/src/features/library/details/) 展示所选教材的学习进度、快捷操作和配套文件，处理移除确认。
- [`library/quiz/`](apps/web/src/features/library/quiz/) 显示题库预览、题目表格和更换题库的确认弹窗。

[阅读页](apps/web/src/pages/reader-page.tsx)调用 [useReadingSession](apps/web/src/features/reader/use-reading-session.ts) 管理本次阅读。这个 Hook 通过 [useReaderId](apps/web/src/hooks/use-reader-id.ts) 获取教材编号，从导航状态解析[阅读入口](apps/web/src/shared/study/reader-entry.ts)，再通过 [useOpenMaterial](apps/web/src/features/reader/use-open-material.ts) 打开教材。浏览器前进和后退时保留最新的练习位置。

例如，从 `/reader/5` 切到 `/reader/8` 时，阅读会话通知[存储层](apps/web/src/data/persistence/material-retention.ts)保留教材 8。返回资料库时结束阅读，原地址重试时继续保留正文。如果教材 5 的编辑还没保存，[保存队列](apps/web/src/data/persistence/save-queue.ts)会等保存成功后再释放它。期间重新打开教材 5 会取消这次释放。

[学习工作区](apps/web/src/features/reader/workspace/study-workspace.tsx)组合[阅读区](apps/web/src/features/reader/reading-pane.tsx)、练习和笔记面板。

- [`reader/workspace/`](apps/web/src/features/reader/workspace/) 管理分栏、窄屏抽屉、面板切换和笔记编辑后的焦点恢复。
- [`reader/toolbar/`](apps/web/src/features/reader/toolbar/) 提供目录跳转、显示模式、字号和缩放选项。
- [`reader/pdf/`](apps/web/src/features/reader/pdf/) 管理原页画布、可选文字层、缩放和翻页预绘。
- [`reader/text/`](apps/web/src/features/reader/text/) 排版正文、插图和扫描页识别结果。
- [`reader/navigation/`](apps/web/src/features/reader/navigation/) 恢复滚动位置，从题目或笔记定位到原文，支持返回错题重答。
- [`reader/gestures/`](apps/web/src/features/reader/gestures/) 处理滚轮、触控板和指针拖动翻页，共用方向判断和翻页条件。
- [`reader/selection/`](apps/web/src/features/reader/selection/) 处理文字选区、PDF 框选、高亮、下划线和摘录笔记入口。

首页同步挂载导入按钮和快捷键，打开弹窗时才加载[导入表单](apps/web/src/features/import/import-form.tsx)。

- [`apps/web/src/components/`](apps/web/src/components/) 放跨页面或跨功能复用的公共业务组件，包括教材加载、导入文件选择、PDF 摘录预览、AI 提示词弹窗和错误边界。
- [`apps/web/src/hooks/`](apps/web/src/hooks/) 放跨功能复用的 Hook。例如，资料库、阅读目录和笔记列表都通过 [useListFocus](apps/web/src/hooks/use-list-focus.ts) 控制键盘焦点。
- [`apps/web/src/shared/materials/`](apps/web/src/shared/materials/) 提供资料名称、教材和题库摘要、目录视图类型。导入和打开教材时都通过 `@pageloop/reader` 解析教材。导入、重新打开和写入题库时共用 [readQuiz](apps/web/src/shared/materials/read-quiz.ts)。
- [`apps/web/src/shared/study/`](apps/web/src/shared/study/) 放学习面板共用的样式、滚动定位、阅读入口和答题提示词生成逻辑。
- [`apps/web/src/shared/documents/`](apps/web/src/shared/documents/) 管理阅读区和笔记共用的 PDF 文档、摘录绘制和本地 OCR。PDF 文档在最后一个使用者离开时释放，OCR 在发起识别时加载。
- [`data/state/actions/`](apps/web/src/data/state/actions/) 按资料、题库、阅读、练习和笔记划分操作。[useStudyStore](apps/web/src/data/state/study-store.ts) 将这些操作组合到同一个 Zustand store。[currentMaterial](apps/web/src/data/state/selectors.ts) 按窗口内的 `currentMaterialId` 查询当前教材。
- [资料库快照](apps/web/src/data/persistence/library-snapshot.ts) 启动时载入清单和学习记录，打开教材时才[解析原件](apps/web/src/data/persistence/lazy-material.ts)。[保存队列](apps/web/src/data/persistence/save-queue.ts) 以已确认的快照为基准[构造增量请求](apps/web/src/data/persistence/prepare-save.ts)，只上传尚未入库的原件。
- [持久化入口](apps/web/src/data/persistence/persistence.ts) 协调[启动恢复与自动保存](apps/web/src/data/persistence/library-session.ts)、[教材释放](apps/web/src/data/persistence/material-retention.ts)和[退出与刷新保护](apps/web/src/data/persistence/leave-guard.ts)。切书时保留未保存的教材，收到回执后再释放。

Web 应用通过 pnpm 工作区依赖引用 `packages/` 下的四个包。TypeScript 和 Vite 都按各包 `package.json` 的 `exports` 解析公开入口。

- `packages/reader/` 解析 PDF、DOCX、EPUB 和 TXT，通过 [`@pageloop/reader/pdf`](packages/reader/src/pdf.ts) 提供 PDF 原页和可选文字的布局信息。
- `packages/quiz/` 提供两个入口。[`@pageloop/quiz`](packages/quiz/src/index.ts) 定义题型、解析题库 JSON，按教材标题、PDF 页码或题库自定义章节分组。[`@pageloop/quiz/practice`](packages/quiz/src/practice.ts) 处理作答、判分、进度统计、题目导航和答题反馈。`apps/web/src/features/practice/` 负责练习和错题回看的界面交互。
- `packages/storage/` 校验桌面读写协议和文件摘要，`src-tauri/src/storage.rs` 管理 SQLite 事务与文件副本。改动前阅读[数据存储开发规范](docs/storage.md)。
- `packages/ui/` 放公共组件、主题样式和工具函数。新增或修改组件时参考[公共组件开发规范](docs/ui-components.md)。
- `src-tauri/` 负责桌面宿主、原生命令和持久化。改动前阅读 [Rust 开发规范](docs/rust.md)。

## 开发检查

在仓库根目录按需运行：

- `pnpm check` 依次运行前端和 Rust 检查，出现警告也会失败。需要 Rust 1.95 或更高版本、rustfmt、Clippy 和 Tauri 系统依赖。
- `pnpm check:web` 单独运行 Biome 和 ESLint 的 React Hooks 检查。只检查 Hooks 时运行 `pnpm check:hooks`。
- `pnpm check:rust` 单独运行 rustfmt 和 Clippy。使用 rustup 时可用 `rustup component add rustfmt clippy` 安装检查工具。
- `pnpm typecheck` 检查 TypeScript 类型，适合在修改代码时运行。
- `pnpm build` 先检查类型，再构建 Web 应用，适合在提交前确认项目能生成生产版本。
- `pnpm test` 运行前端和仓库工具测试。`pnpm test:rust` 验证桌面数据库初始化、版本校验、并发写入、重试和文件保护。

### 浏览器测试

首次运行前，在仓库根目录安装测试用的 Chromium：

```sh
pnpm exec playwright install chromium
```

运行 `pnpm test:e2e`。浏览器测试覆盖从首页导入样例教材并切换小节的流程，以及 `/components` 示例页中的组件交互。

## 自动发布 macOS 版

[发布工作流](.github/workflows/release.yml)只在新推送 `v主版本.次版本.修订号` 格式的标签时自动构建。正常推送 `main`、推送预发布标签或删除标签均不会发布。仓库需启用 GitHub Actions，并允许发布任务使用内置的 `GITHUB_TOKEN` 写入仓库内容。

发布前，确认待发布的提交已包含工作流和[发布说明](.github/release-notes.md)，且 [Cargo.toml](src-tauri/Cargo.toml) 中的应用版本与 [Cargo.lock](src-tauri/Cargo.lock) 一致。按[数据存储开发规范](docs/storage.md#桌面退出回归)验证对应平台的保存与重开流程。工作流只负责打包和发布。

例如，要发布 `0.1.2`，在待发布的提交上执行以下命令。**第二条命令会触发公开发布。**

```sh
git tag -a v0.1.2 -m "循页 PageLoop v0.1.2"
git push origin refs/tags/v0.1.2
```

在 [Actions](https://github.com/xhconceit/PageLoop/actions/workflows/release.yml) 查看进度。工作流核对标签与桌面版本，构建临时签名的 Apple 芯片版 DMG，核验两份第三方源码并生成 `SHA256SUMS`。发布任务再次核对标签指向和附件，随后自动生成变更说明并创建 [GitHub Release](https://github.com/xhconceit/PageLoop/releases)。安装包未经过 Apple 公证。

遇到临时网络错误，可在对应的 Actions 运行页重跑失败任务。上传中断时先检查 Releases 中是否留下同名草稿。已公开的版本如需修正，请递增版本号并发布新标签。

如果标签构建成功、发布失败，且发布逻辑已在 `main` 修正，可在附件保留期内（7 天）选择此工作流的 **Run workflow**，分支选 `main`，填写原运行地址中 `/runs/` 后的数字。重试会核对原任务、标签和附件，沿用原安装包直接发布，无需移动标签。

## 开源许可证

循页（PageLoop）采用 [MIT 许可证](./LICENSE)。欢迎使用、修改和分发，分发时请保留版权声明与许可声明。

Copyright © 2026 xhconceit

第三方依赖、字体和文字识别模型等资源各自适用原有许可，详见[第三方许可声明](./THIRD_PARTY_NOTICES.md)。

发布 Apple 芯片版 macOS 安装包时，请在同一下载页提供 [Liberation Sans 和 option-ext 的对应源码](./THIRD_PARTY_NOTICES.md#第三方源码)。自动发布会附上两份源码包。手动打包时，打包命令会将许可文件放进应用，源码包需单独准备。更新相关依赖时请同步核对工作流中的源码地址、文件名和校验值。
