# PageLoop

PageLoop 是面向 macOS 和 Windows 的桌面学习应用。左边读教材，右边做配套题。答错时回到原文，读完再答。

首版支持多套教材与配套题库，每套独立保存阅读位置、练习进度和笔记。已确认的功能范围和双平台验收场景见[桌面版首版需求 v0.2](docs/desktop-requirements.md)。

## 首版功能

- **教材与题库**：分别导入教材和 JSON 题库。教材支持文字版 PDF、DOCX、EPUB 和 TXT，同一份题库可以混合五种题型。
- **客观题**：单选、多选、填空自动判分。多选题要求所选项与标准答案完全一致。填空题支持每空多个可接受答案，重答时保留已答对的内容。
- **主观题**：简答和论述采用自评。可以保留草稿、回看原文后修改，也可以主动查看参考答案。
- **错题回看**：答错且已关联原文时，左侧自动跳转并临时标亮相关句子，右侧保留原题。重新作答后，临时高亮消退。
- **画线与批注**：选中文字即可画线或写批注，也可以直接给系统标亮的原文加批注。个人画线持续保留，批注默认收起，点击句旁图标展开。
- **页底笔记**：无需选中文字即可写整页笔记，翻回来时直接显示在页底。

## 题库示例

```json
{
  "title": "植物学练习",
  "questions": [
    {
      "id": "q01",
      "type": "single_choice",
      "prompt": "根吸收的水分主要通过哪种组织向上运输？",
      "options": {
        "A": "韧皮部",
        "B": "木质部"
      },
      "answer": "B",
      "quote": "根部吸收的水分通过木质部向上运输。"
    }
  ]
}
```

`quote` 是可选的教材原文摘录。导入时会忽略排版产生的换行和多余空格，只有唯一匹配时才建立关联。未填写、找不到或匹配到多处时，题目仍可正常作答，阅读器保留当前位置。

## 桌面版技术选型

首版选用 **Tauri 3 + CEF**（Chromium Embedded Framework）。macOS 和 Windows 安装包都将内置同一版本的 Chromium，使 PDF 文字选区、EPUB 排版和原文高亮可以针对同一渲染引擎开发和测试。两个平台仍按首版需求分别验收。

选型确认时（2026 年 12 月 3 日），Tauri 3 的 CEF 运行时处于 Alpha 阶段，后续版本的接口可能调整。随应用分发 Chromium 也会增加安装包体积。[Tauri 官方 CEF 说明](https://v3.tauri.app/develop/cef/)

### 本地存储

macOS 和 Windows 均采用 **SQLite + 应用本地文件目录**。Tauri 的 Rust 层管理数据库和文件，React 界面通过它导入资料、保存草稿和恢复学习。整个过程可离线完成。

| 保存位置 | 保存内容 |
|---|---|
| 应用本地文件目录 | 导入时复制教材和配套 JSON 题库。后续从副本读取，用户可以移动或重命名原文件。 |
| 一个 SQLite 数据库 | 资料库清单、上次打开的资料，以及每套资料的阅读位置、当前题目、练习进度、答案、草稿、画线、批注和页底笔记。 |

每套资料分配一个稳定的 ID。答案和草稿按资料 ID 与题目 ID 共同保存，即使两套题库都有 `q03`，也能分别恢复各自的答案和草稿。

输入草稿时自动保存，切换资料前完成当前草稿的最后一次写入。提交答案时，答案与练习进度在同一笔 SQLite 事务中保存，确保重开应用后题号和答案一致。

## Web 原型与前端工程

当前仓库包含可交互的 HTML 原型和前端工程骨架。下表记录前端技术与模块规划。

| 模块 | 技术与用途 |
|---|---|
| 项目管理 | pnpm workspace 管理 monorepo |
| 前端开发 | React、TypeScript、Vite |
| 界面 | Tailwind CSS 负责双栏布局与阅读样式，shadcn/ui 提供答题控件和批注弹层 |
| 教材解析 | PDF.js 读取 PDF，Mammoth.js 读取 DOCX，epub.js 读取 EPUB，TXT 按纯文本读取 |
| 题库校验 | JSON Schema 定义五种题型，Ajv 校验导入文件 |
| 原文定位 | 保存教材标识、页码或章节、摘录及文字起止位置，供错题回看、画线和批注共用 |
| 原型存储 | HTML 原型使用 IndexedDB 保存教材、题库与学习记录。同一浏览器打开同一网址可继续学习，清除该网站的数据会删除原型记录。 |
| 单元测试 | Vitest 验证判分、跨行摘录匹配、重复摘录不跳转等规则 |
| 端到端测试 | Playwright 验证从导入、答错回看、写批注到重答的完整流程，以及刷新后的记录恢复 |

## 目录结构

### 开发时的项目目录（目标）

前端工程目前位于 `apps/web`。开发桌面版时将其迁移至 `apps/desktop`，与 Tauri 桌面端一起构建 macOS 和 Windows 应用。下图列出目标结构中的主要文件。

```text
PageLoop/
├── apps/
│   └── desktop/
│       ├── src/                     # React 界面
│       │   ├── App.tsx
│       │   └── features/
│       │       ├── library/         # 资料库列表、导入与切换
│       │       ├── reader/          # 阅读、翻页与原文高亮
│       │       ├── practice/        # 作答、重答与自评
│       │       └── notes/           # 画线、批注与页底笔记
│       ├── src-tauri/               # Tauri 3 + CEF 桌面端
│       │   ├── src/
│       │   │   ├── main.rs          # 应用启动
│       │   │   ├── commands.rs      # 供界面调用的导入、保存与恢复操作
│       │   │   ├── library.rs       # 管理教材与题库副本
│       │   │   └── db.rs            # SQLite 连接、查询与事务
│       │   ├── migrations/          # 建表与数据库版本升级
│       │   ├── Cargo.toml
│       │   └── tauri.conf.json
│       └── e2e/                     # 桌面端学习流程验收
├── packages/
│   ├── reader/                      # 教材解析、正文索引与摘录定位
│   ├── quiz/                        # 题库校验与判分
│   ├── storage/                     # 调用 Rust 存储操作的 TypeScript 接口
│   └── ui/                          # 通用组件与主题
├── docs/
│   ├── desktop-requirements.md
│   └── design-system.md
├── PageLoop-原型.html                # 可交互的学习流程样例
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
└── README.md
```

### 安装后的用户数据目录（目标）

macOS 和 Windows 各自使用系统为当前用户提供的应用数据目录，内部布局相同。

```text
<PageLoop 应用数据目录>/
├── pageloop.sqlite                  # 所有资料的目录信息与学习记录
└── materials/
    ├── <资料 A 的 ID>/
    │   ├── textbook.pdf             # 教材副本，保留导入文件的扩展名
    │   └── quiz.json                # 本套资料的题库副本
    └── <资料 B 的 ID>/
        ├── textbook.epub
        └── quiz.json
```

资料库向用户显示教材名称，磁盘上按稳定的资料 ID 建目录。同名教材可分别保存。数据库记录副本相对于应用数据目录的路径，例如 `materials/<资料 A 的 ID>/textbook.pdf`。
