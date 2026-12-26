// packages/ui/src/pages/examples 中 15 个示例的属性表与用法说明。
export const componentDocs = {
  expander: {
    rows: [
      [
        "collapsed",
        '"left" | "right" | null',
        "是",
        "—",
        [
          "被收起的一栏。",
          {
            code: "null",
          },
          " 表示两栏都显示，胶囊内是左右两个收起按钮；",
          {
            code: "left",
          },
          " ",
          "只显示右箭头，",
          {
            code: "right",
          },
          " 只显示左箭头，单侧状态下胶囊更宽大并由单个按钮占满。",
        ],
      ],
      [
        "onCollapsedChange",
        "(collapsed: ExpanderSide | null) => void",
        "是",
        "—",
        [
          "点收起按钮时传入对应的一栏，点恢复按钮时传入 ",
          {
            code: "null",
          },
          "。调用方据此更新两栏布局。",
        ],
      ],
      [
        "controls",
        "{ left?: string; right?: string }",
        "否",
        "—",
        [
          "左右两栏元素的 ",
          {
            code: "id",
          },
          "。传入后，收起和恢复某一栏的按钮通过",
          " ",
          {
            code: "aria-controls",
          },
          " 关联该栏；缺省的一侧不输出该属性。",
        ],
      ],
      [
        "aria-label",
        "string",
        "否",
        [
          {
            code: '"分栏显隐控件"',
          },
        ],
        "分组控件的无障碍名称，同页有多组分栏控件时用于区分。",
      ],
      ["className", "string", "否", "—", "附加到外层分组容器的样式类名"],
    ],
    note: [
      "设置 ",
      {
        code: "aria-disabled",
      },
      " 后按钮仍可聚焦，无法收起和恢复栏位。其余原生",
      " ",
      {
        code: "<div>",
      },
      " 属性（不含 ",
      {
        code: "children",
      },
      " 与 ",
      {
        code: "role",
      },
      "）透传至外层分组容器，容器固定设置 ",
      {
        code: 'role="group"',
      },
      "。",
    ],
  },
  segments: {
    rows: [
      ["Segments"],
      ["value", "string", "否", "—", "受控模式下当前选中的分段值，与某个 Segment 的 value 对应"],
      [
        "defaultValue",
        "string",
        "否",
        "—",
        "非受控模式下的初值，不能与 value 同时使用。省略时初始没有选中项",
      ],
      [
        "onValueChange",
        "(value: string) => void",
        "受控时必填",
        "—",
        "激活其他分段项时传入对应的 value。再次激活当前项不会触发",
      ],
      [
        "variant",
        '"solid" | "outline" | "elevated"',
        "否",
        [
          {
            code: '"solid"',
          },
        ],
        "分段轨道、文字与指示块的视觉表面",
      ],
      [
        "size",
        '"sm" | "md"',
        "否",
        [
          {
            code: '"md"',
          },
        ],
        "分段控件的间距、内边距与字号档位",
      ],
      [
        "shape",
        '"pill" | "rect"',
        "否",
        [
          {
            code: '"pill"',
          },
        ],
        "轨道、分段项与指示块的圆角轮廓（竖排胶囊轨道自动使用中圆角）",
      ],
      [
        "orientation",
        '"horizontal" | "vertical"',
        "否",
        [
          "读 ",
          {
            code: "aria-orientation",
          },
          "，默认 ",
          {
            code: '"horizontal"',
          },
        ],
        "分段项排列方向及指示器尺寸过渡轴向",
      ],
      [
        "disabled",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        [
          "禁用组内所有 ",
          {
            code: "Segment",
          },
          "。设置 ",
          {
            code: "aria-disabled",
          },
          " 也可禁用整组",
        ],
      ],
      [
        "asChild",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        [
          "通过 Radix ",
          {
            code: "Slot.Root",
          },
          " 将轨道属性与样式合并到唯一子元素",
        ],
      ],
      [
        "role",
        "AriaRole",
        "否",
        "—",
        [
          "轨道语义角色（如独立用作按钮组时设为 ",
          {
            code: '"group"',
          },
          "）",
        ],
      ],
      ["aria-label", "string", "否", "—", "为分段组提供无障碍名称"],
      ["aria-labelledby", "string", "否", "—", "引用页面已有标题元素 ID 作为分段组名称"],
      [
        "aria-orientation",
        '"horizontal" | "vertical"',
        "否",
        "—",
        [
          "声明轨道方向；省略 ",
          {
            code: "orientation",
          },
          " 时会读取该属性",
        ],
      ],
      [
        "children",
        "ReactNode",
        "asChild 时必填",
        "—",
        [
          "分段按钮项（通常为一组 ",
          {
            code: "Segment",
          },
          "）",
        ],
      ],
      ["className", "string", "否", "—", "附加到分段轨道容器的样式类名"],
      ["Segment"],
      [
        "asChild",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        [
          "通过 Radix ",
          {
            code: "Slot.Root",
          },
          " 将分段项属性与样式合并到唯一子元素",
        ],
      ],
      [
        "type",
        '"button" | "submit" | "reset"',
        "否",
        [
          {
            code: '"button"',
          },
        ],
        [
          "原生按钮类型（传入其他值时覆盖默认的 ",
          {
            code: '"button"',
          },
          "）",
        ],
      ],
      [
        "disabled",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        "禁用分段项并阻止子链接跳转。仅使用 aria-disabled 时仍可聚焦",
      ],
      [
        "value",
        "string",
        "否",
        "—",
        [
          "分段值。传入后由 ",
          {
            code: "Segments",
          },
          " 管理选中状态并设置 ",
          {
            code: "aria-pressed",
          },
          "；省略时由外层（如 Tabs）自行标记选中项",
        ],
      ],
      [
        "onClick",
        "MouseEventHandler<HTMLButtonElement> | MouseEventHandler<HTMLElement>",
        "否",
        "—",
        "在分段选择前触发，可用 preventDefault() 取消选择。asChild 模式下事件来自子元素",
      ],
      [
        "children",
        "ReactNode",
        "asChild 时必填",
        "—",
        "分段项展示文案或图标。asChild 时传入单个元素",
      ],
      ["className", "string", "否", "—", "附加到分段按钮的样式类名"],
    ],
    note: [
      "其余原生 ",
      {
        code: "<div>",
      },
      " 属性透传至 ",
      {
        code: "Segments",
      },
      "，其余原生",
      " ",
      {
        code: "<button>",
      },
      " 属性透传至 ",
      {
        code: "Segment",
      },
      "。",
    ],
  },
  tabs: {
    rows: [
      ["Tabs"],
      ["defaultValue", "string", "与 value 二选一", "—", "非受控模式下初始选中的标签值"],
      ["value", "string", "与 defaultValue 二选一", "—", "受控模式下当前选中的标签值"],
      ["onValueChange", "(value: string) => void", "受控时必填", "—", "选中标签变更时的回调"],
      [
        "orientation",
        '"horizontal" | "vertical"',
        "否",
        [
          {
            code: '"horizontal"',
          },
        ],
        [
          "标签排列方向与方向键导航轴向，同时同步至 ",
          {
            code: "TabsList",
          },
          " 与内置指示器",
        ],
      ],
      [
        "dir",
        '"ltr" | "rtl"',
        "否",
        [
          {
            code: '"ltr"',
          },
        ],
        "水平方向键导航与文本方向",
      ],
      [
        "activationMode",
        '"automatic" | "manual"',
        "否",
        [
          {
            code: '"automatic"',
          },
        ],
        "方向键移动焦点时自动切换面板，或需按 Enter/空格手动激活",
      ],
      [
        "asChild",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        "将根容器属性与样式合并到唯一子元素",
      ],
      [
        "children",
        "ReactNode",
        "asChild 时必填",
        "—",
        [
          "包含 ",
          {
            code: "TabsList",
          },
          " 与对应的 ",
          {
            code: "TabsContent",
          },
        ],
      ],
      ["className", "string", "否", "—", "附加到根容器的样式类名"],
      ["TabsList"],
      [
        "variant",
        '"solid" | "outline" | "elevated"',
        "否",
        [
          {
            code: '"solid"',
          },
        ],
        "标签栏视觉表面",
      ],
      [
        "size",
        '"sm" | "md"',
        "否",
        [
          {
            code: '"md"',
          },
        ],
        "标签栏间距、内边距与字号档位",
      ],
      [
        "shape",
        '"pill" | "rect"',
        "否",
        [
          {
            code: '"pill"',
          },
        ],
        "标签栏、标签按钮与指示块的圆角轮廓",
      ],
      ["aria-label", "string", "与 aria-labelledby 二选一", "—", "为整组标签提供无障碍名称"],
      [
        "aria-labelledby",
        "string",
        "与 aria-label 二选一",
        "—",
        "引用页面已有标题元素 ID 作为标签栏名称",
      ],
      [
        "loop",
        "boolean",
        "否",
        [
          {
            code: "true",
          },
        ],
        "方向键移至首尾标签时是否循环聚焦另一端",
      ],
      [
        "asChild",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        "将标签栏属性与样式合并到唯一子元素",
      ],
      [
        "children",
        "ReactNode",
        "asChild 时必填",
        "—",
        [
          "一组 ",
          {
            code: "TabsTrigger",
          },
        ],
      ],
      ["className", "string", "否", "—", "附加到标签列表轨道的样式类名"],
      ["TabsTrigger"],
      [
        "value",
        "string",
        "是",
        "—",
        [
          "与对应 ",
          {
            code: "TabsContent",
          },
          " 配对的唯一标签值",
        ],
      ],
      [
        "disabled",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        "禁用标签或其子元素后，方向键跳过该项。给 Tabs 或 TabsList 设置 aria-disabled 可禁用整组",
      ],
      [
        "asChild",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        "将标签按钮属性与样式合并到唯一子元素",
      ],
      ["children", "ReactNode", "是", "—", "标签按钮展示文案或图标。asChild 时传入单个元素"],
      ["className", "string", "否", "—", "附加到标签按钮的样式类名"],
      ["TabsContent"],
      [
        "value",
        "string",
        "是",
        "—",
        [
          "与对应 ",
          {
            code: "TabsTrigger",
          },
          " 配对的内容面板值",
        ],
      ],
      ["forceMount", "true", "否", "—", "强制始终挂载未激活面板（常配合样式预留面板空间或做动画）"],
      [
        "asChild",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        "将内容面板属性与样式合并到唯一子元素",
      ],
      ["children", "ReactNode", "asChild 时必填", "—", "当前标签对应展示的内容"],
      ["className", "string", "否", "—", "附加到内容面板的样式类名"],
    ],
    note: [
      "其余属性透传至对应的 Radix Tabs 原语（",
      {
        code: "Root",
      },
      " / ",
      {
        code: "List",
      },
      " /",
      " ",
      {
        code: "Trigger",
      },
      " / ",
      {
        code: "Content",
      },
      "）。",
    ],
  },
  pager: {
    rows: [
      [
        "page",
        "number",
        "是",
        "—",
        [
          "当前页码（从 ",
          {
            code: "1",
          },
          " 开始，传入值会取整并限制在有效范围内）",
        ],
      ],
      [
        "total",
        "number",
        "是",
        "—",
        [
          "总页数（非正整数或 ",
          {
            code: "<= 0",
          },
          " 时视为 0 项，禁用两侧按钮并显示空状态）",
        ],
      ],
      ["onPageChange", "(page: number) => void", "是", "—", "请求翻页时的回调，每次传入目标页码"],
      [
        "repeatOnHold",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        "按住箭头连续翻页，松开、移出或到达首尾时停止。单击仍翻一页。",
      ],
      [
        "labels",
        "{ previous?: string; next?: string; empty?: string; status?: (page: number, total: number) => string }",
        "否",
        "默认中文文案",
        [
          "仅覆盖传入字段：",
          {
            code: "previous",
          },
          " 默认 ",
          {
            code: '"上一页"',
          },
          "、",
          {
            code: "next",
          },
          " 默认",
          " ",
          {
            code: '"下一页"',
          },
          "、",
          {
            code: "empty",
          },
          " 默认 ",
          {
            code: '"暂无页码"',
          },
          "、",
          {
            code: "status",
          },
          " ",
          "默认",
          " ",
          {
            code: ["`$", "{", "page", "}", " / $", "{", "total", "}", " 页`"],
          },
        ],
      ],
      [
        "aria-label",
        "string",
        "否",
        [
          {
            code: '"分页"',
          },
        ],
        "分页导航区域的无障碍名称；同页有多个分页器时建议传入以区分",
      ],
      ["aria-labelledby", "string", "否", "—", "引用页面已有标题元素 ID 作为导航区域名称"],
      [
        "className",
        "string",
        "否",
        "—",
        [
          "附加到外层 ",
          {
            code: "<nav>",
          },
          " 的样式类名。可通过 ",
          {
            code: 'data-slot="button"',
          },
          " 和",
          " ",
          {
            code: 'data-slot="pager-status"',
          },
          " 分别调整按钮和页码",
        ],
      ],
    ],
    note: [
      "翻到首尾页时，若当前按钮被禁用，焦点会移到页码。设置 ",
      {
        code: "aria-disabled",
      },
      " ",
      "后无法翻页，原可用的按钮仍可聚焦。其余原生 ",
      {
        code: "<nav>",
      },
      " 属性（不含",
      " ",
      {
        code: "children",
      },
      "）透传至分页导航容器。",
    ],
  },
  progress: {
    rows: [
      [
        "value",
        "number",
        "是",
        "—",
        [
          "当前完成数值，自动钳制在 ",
          {
            code: "[0, max]",
          },
          " 区间（非有限数值按 ",
          {
            code: "0",
          },
          " 处理）",
        ],
      ],
      [
        "max",
        "number",
        "否",
        [
          {
            code: "100",
          },
        ],
        [
          "总量上限；需为大于 ",
          {
            code: "0",
          },
          " 的有限数值，否则回退为 ",
          {
            code: "100",
          },
        ],
      ],
      [
        "size",
        '"sm" | "md"',
        "否",
        [
          {
            code: "md",
          },
        ],
        "小号轨道为 38 × 3px，默认轨道为 110 × 6px。空间不足时轨道可缩短。",
      ],
      [
        "showPercentage",
        "boolean",
        "否",
        [
          {
            code: "true",
          },
        ],
        "是否在轨道右侧显示四舍五入后的整数百分比",
      ],
      ["aria-label", "string", "与 aria-labelledby 二选一", "—", "为进度条提供读屏可识别的名称"],
      [
        "aria-labelledby",
        "string",
        "与 aria-label 二选一",
        "—",
        "引用页面已有标题元素 ID 作为进度条无障碍名称",
      ],
      [
        "className",
        "string",
        "否",
        "—",
        [
          "附加到外层进度条容器的样式类名（如传入 ",
          {
            code: "w-full",
          },
          " 占满宽度）",
        ],
      ],
    ],
    note: [
      "其余原生 ",
      {
        code: "<div>",
      },
      " 属性（不含 ",
      {
        code: "children",
      },
      "、",
      {
        code: "role",
      },
      " 与",
      " ",
      {
        code: "aria-value*",
      },
      "）透传至 Radix ",
      {
        code: "Progress.Root",
      },
      "。",
    ],
  },
  banner: {
    rows: [
      [
        "variant",
        '"success" | "error"',
        "是",
        "—",
        [
          "反馈语义类型，决定图标（勾号/叉号）、配色与默认 ",
          {
            code: "role",
          },
        ],
      ],
      ["children", "ReactNode", "是", "—", "反馈提示消息内容，容器较窄时自动换行"],
      [
        "role",
        "AriaRole",
        "否",
        [
          {
            code: '"status"',
          },
          "（",
          {
            code: "success",
          },
          "）/ ",
          {
            code: '"alert"',
          },
          "（",
          {
            code: "error",
          },
          "）",
        ],
        "覆盖默认的读屏播报优先级",
      ],
      ["className", "string", "否", "—", "附加到横幅外层容器的样式类名"],
    ],
    note: [
      "其余原生 ",
      {
        code: "<div>",
      },
      " 属性透传至横幅容器。",
    ],
  },
  badge: {
    rows: [
      ["children", "ReactNode", "是", "—", "徽标内展示的题型、标签或学习状态文案"],
      [
        "variant",
        '"neutral" | "accent" | "success" | "error"',
        "否",
        [
          {
            code: '"neutral"',
          },
        ],
        "徽标语义底色与文字颜色变体",
      ],
      [
        "className",
        "string",
        "否",
        "—",
        [
          "附加到徽标 ",
          {
            code: "<span>",
          },
          " 的样式类名",
        ],
      ],
    ],
    note: [
      "其余原生 ",
      {
        code: "<span>",
      },
      " 属性透传至徽标元素。",
    ],
  },
  icon: {
    rows: [
      [
        "name",
        '"book" | "square-check" | "pencil-line" | "message-square" | "search" | "check" | "x" | "chevron-left" | "chevron-right" | "chevron-down" | "plus" | "trash" | "upload" | "file" | "info" | "moon" | "square-menu" | "sun" | "panel-left" | "circle-question"',
        "是",
        "—",
        [
          "内置图标名称，外部仅通过 ",
          {
            code: "@pageloop/ui",
          },
          " 统一托管的图标名调用",
        ],
      ],
      [
        "size",
        '"sm" | "md" | "lg" | "xl"',
        "否",
        [
          {
            code: '"md"',
          },
        ],
        [
          "图标边长档位：",
          {
            code: "sm",
          },
          " 14px、",
          {
            code: "md",
          },
          " 16px、",
          {
            code: "lg",
          },
          " 20px、",
          {
            code: "xl",
          },
          " 24px",
        ],
      ],
      [
        "strokeWidth",
        "number | string",
        "否",
        [
          {
            code: "1.5",
          },
        ],
        "设置 SVG 图标的描边宽度",
      ],
      [
        "aria-label",
        "string",
        "否",
        "—",
        [
          "独立图标的可读名称；传入时自动移除 ",
          {
            code: "aria-hidden",
          },
          " 并设置 ",
          {
            code: 'role="img"',
          },
        ],
      ],
      [
        "aria-labelledby",
        "string",
        "否",
        "—",
        [
          "引用页面已有元素 ID 作为可读名称；同样自动切换为 ",
          {
            code: 'role="img"',
          },
        ],
      ],
      [
        "aria-hidden",
        'boolean | "true" | "false"',
        "否",
        [
          "无可读名称时 ",
          {
            code: "true",
          },
        ],
        "控制是否对读屏隐藏；装饰性图标默认隐藏",
      ],
      [
        "className",
        "string",
        "否",
        "—",
        [
          "附加到 ",
          {
            code: "<svg>",
          },
          " 的样式类名（颜色默认继承父级 ",
          {
            code: "currentColor",
          },
          "）",
        ],
      ],
    ],
    note: [
      "其余原生 ",
      {
        code: "<svg>",
      },
      " 属性（如 ",
      {
        code: "role",
      },
      "）透传至底层",
      " ",
      {
        code: "<svg>",
      },
      " 元素。",
    ],
  },
  checkbox: {
    rows: [
      [
        "indeterminate",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        [
          "控制部分选中横线状态（同步原生 DOM ",
          {
            code: "indeterminate",
          },
          " 属性，常用于全选框）",
        ],
      ],
      ["checked", "boolean", "否", "—", "受控模式下是否勾选。重置表单时保留当前值"],
      ["defaultChecked", "boolean", "否", "—", "非受控模式下初始是否勾选，不能与 checked 同时使用"],
      [
        "onChange",
        "ChangeEventHandler<HTMLInputElement>",
        "可编辑且受控时必填",
        "—",
        "勾选状态变化时的回调",
      ],
      [
        "disabled",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        [
          "设置 disabled 或 aria-disabled 后，浏览器会跳过该多选框的聚焦和提交。可用",
          " ",
          {
            code: "<fieldset disabled>",
          },
          " 整组禁用",
        ],
      ],
      ["name", "string", "否", "—", "表单提交时同组多选项共用的字段名"],
      ["value", "string | number", "否", "—", "表单提交时该选项对应的值"],
      [
        "required",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        "原生必填校验标记",
      ],
      [
        "aria-invalid",
        'boolean | "true" | "false"',
        "否",
        "—",
        "标记校验失败状态，触发错误边框样式",
      ],
      ["aria-describedby", "string", "否", "—", "关联错误提示或辅助说明元素的 ID"],
      [
        "ref",
        "Ref<HTMLInputElement>",
        "否",
        "—",
        [
          "获取底层 ",
          {
            code: '<input type="checkbox">',
          },
          " 元素引用",
        ],
      ],
      ["className", "string", "否", "—", "附加到多选框控件的样式类名"],
    ],
    note: [
      "其余原生 ",
      {
        code: "<input>",
      },
      " 属性透传至复选框元素。",
    ],
  },
  radio: {
    rows: [
      ["name", "string", "否", "—", "将同组互斥单选框关联为同一字段的表单名称"],
      ["value", "string | number", "否", "—", "当前单选项代表的表单提交值"],
      ["checked", "boolean", "否", "—", "受控模式下的选中状态。重置表单时保留当前值"],
      [
        "defaultChecked",
        "boolean",
        "否",
        "—",
        "非受控模式下的初始选中状态，不能与 checked 同时使用",
      ],
      [
        "onChange",
        "ChangeEventHandler<HTMLInputElement>",
        "可编辑且受控时必填",
        "—",
        "选中该单选项时的回调",
      ],
      [
        "disabled",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        [
          "设置 disabled 或 aria-disabled 后，浏览器会跳过该单选框的聚焦和提交。可用",
          " ",
          {
            code: "<fieldset disabled>",
          },
          " 整组禁用",
        ],
      ],
      [
        "required",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        "标记同组单选为必选",
      ],
      [
        "aria-invalid",
        'boolean | "true" | "false"',
        "否",
        "—",
        "标记校验失败状态，触发错误边框样式",
      ],
      ["aria-describedby", "string", "否", "—", "关联错误提示或辅助说明元素的 ID"],
      ["className", "string", "否", "—", "附加到单选框控件的样式类名"],
    ],
    note: [
      "其余原生 ",
      {
        code: "<input>",
      },
      " 属性透传至单选框元素。",
    ],
  },
  textarea: {
    rows: [
      [
        "minRows",
        "number",
        "否",
        "—",
        [
          "自适应高度的最小行数（",
          {
            code: ">= 1",
          },
          " 向下取整）；传入 ",
          {
            code: "minRows",
          },
          " 或",
          " ",
          {
            code: "maxRows",
          },
          " 即启用自适应",
        ],
      ],
      [
        "maxRows",
        "number",
        "否",
        "—",
        [
          "自适应高度的最大行数（",
          {
            code: ">= 1",
          },
          " 向下取整且不小于下限），超出后在框内滚动",
        ],
      ],
      [
        "rows",
        "number",
        "否",
        "—",
        [
          "原生初始行数；仅传 ",
          {
            code: "maxRows",
          },
          " 时也参与最小行数推导",
        ],
      ],
      ["value", "string", "否", "—", "受控模式下的文本内容"],
      ["defaultValue", "string", "否", "—", "非受控模式下的初始文本内容，不能与 value 同时使用"],
      [
        "onChange",
        "ChangeEventHandler<HTMLTextAreaElement>",
        "可编辑且受控时必填",
        "—",
        "文本内容变化时的回调",
      ],
      ["placeholder", "string", "否", "—", "内容为空时的占位提示文案"],
      [
        "readOnly",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        "只读状态（保留聚焦、复制与表单提交能力，不可编辑）",
      ],
      [
        "disabled",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        "设置 disabled 或 aria-disabled 后禁用字段，跳过键盘聚焦和表单提交",
      ],
      [
        "required",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        "原生必填校验标记",
      ],
      [
        "aria-invalid",
        'boolean | "true" | "false"',
        "否",
        "—",
        "标记校验失败状态，触发错误边框与焦点环样式",
      ],
      ["aria-describedby", "string", "否", "—", "关联错误提示元素的 ID"],
      [
        "style",
        "CSSProperties",
        "否",
        "—",
        [
          "内联样式（自适应高度模式下与 ",
          {
            code: "react-textarea-autosize",
          },
          " 类型一致）",
        ],
      ],
      [
        "ref",
        "Ref<HTMLTextAreaElement>",
        "否",
        "—",
        [
          "获取底层 ",
          {
            code: "<textarea>",
          },
          " 元素引用",
        ],
      ],
      ["className", "string", "否", "—", "附加到文本域的样式类名"],
    ],
    note: [
      "其余原生 ",
      {
        code: "<textarea>",
      },
      " 属性透传至底层文本域元素。",
    ],
  },
  select: {
    rows: [
      ["Select"],
      [
        "children",
        "ReactNode",
        "否",
        "—",
        [
          "传入 ",
          {
            code: "<option>",
          },
          " 与 ",
          {
            code: "<optgroup>",
          },
          " ",
          "选项，下拉菜单与原生列表均实时同步读取",
        ],
      ],
      [
        "multiple",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        [
          "为 ",
          {
            code: "true",
          },
          " 时渲染为支持多选的原生可见列表框",
        ],
      ],
      [
        "size",
        "number",
        "否",
        "—",
        "可见行数。大于 1 时显示原生列表框，单行单选使用 Radix 下拉菜单",
      ],
      [
        "value",
        "string | number | readonly string[]",
        "否",
        "—",
        "受控模式的当前值。单选传字符串或数字，多选传字符串数组。单行下拉缺少对应选项时，显示并提交首个可用项，选项恢复后沿用受控值",
      ],
      [
        "defaultValue",
        "string | number | readonly string[]",
        "否",
        "—",
        "非受控模式的初始值，不能与 value 同时传入",
      ],
      [
        "onChange",
        "ChangeEventHandler<HTMLSelectElement>",
        "受控时必填",
        "—",
        [
          "通过 ",
          {
            code: "event.currentTarget",
          },
          " 读取原生选择框。受控时以调用方传回的值为准",
        ],
      ],
      [
        "onFocus",
        "FocusEventHandler<HTMLButtonElement | HTMLSelectElement>",
        "否",
        "—",
        "下拉触发按钮或原生列表框获得焦点时调用",
      ],
      [
        "onBlur",
        "FocusEventHandler<HTMLButtonElement | HTMLSelectElement>",
        "否",
        "—",
        "下拉触发按钮或原生列表框失去焦点时调用",
      ],
      [
        "onKeyDown",
        "KeyboardEventHandler<HTMLButtonElement | HTMLSelectElement>",
        "否",
        "—",
        "在可见控件上按键时调用，可通过 preventDefault() 取消菜单的默认按键操作",
      ],
      [
        "disabled",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        "禁用整个选择器。aria-disabled 为真时同样跳过键盘聚焦和表单提交",
      ],
      [
        "required",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        "原生必填校验标记",
      ],
      ["name", "string", "否", "—", "表单提交时使用的字段名"],
      [
        "form",
        "string",
        "否",
        "—",
        "关联表单的 ID。重置当前表单时，非受控选择恢复默认项，受控选择保留调用方的值",
      ],
      ["dir", '"ltr" | "rtl"', "否", "—", "文本与下拉菜单布局方向"],
      [
        "id",
        "string",
        "否",
        "—",
        [
          "控件 ID（下拉模式下挂在可见触发按钮上，配合 ",
          {
            code: "<label htmlFor>",
          },
          " 使用）",
        ],
      ],
      [
        "aria-label",
        "string",
        "否",
        "—",
        [
          "未绑定 ",
          {
            code: "<label>",
          },
          " 时提供无障碍名称",
        ],
      ],
      ["aria-labelledby", "string", "否", "—", "引用页面已有标签元素 ID 作为无障碍名称"],
      [
        "aria-invalid",
        'boolean | "true" | "false"',
        "否",
        "—",
        "标记校验失败状态，触发错误边框样式",
      ],
      ["aria-describedby", "string", "否", "—", "关联错误提示元素的 ID"],
      [
        "ref",
        "Ref<HTMLSelectElement>",
        "否",
        "—",
        [
          "获取底层 ",
          {
            code: "<select>",
          },
          " 元素引用",
        ],
      ],
      ["className", "string", "否", "—", "附加到下拉触发器或原生列表框的样式类名"],
      ["option"],
      [
        "disabled",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        [
          "在子 ",
          {
            code: "<option>",
          },
          " 上设置，用于禁用单个选项",
        ],
      ],
    ],
    note: [
      "下拉模式下，原生 ",
      {
        code: "<select>",
      },
      " 负责表单提交、校验和输入事件。 样式、无障碍属性、焦点、键盘和指针事件作用于可见触发按钮。可用",
      " ",
      {
        code: 'data-slot="select-value"',
      },
      " 调整选中文本的换行方式。放在 ",
      {
        code: "Dialog",
      },
      " ",
      "中时，菜单显示在弹窗遮罩上方。",
    ],
  },
  input: {
    rows: [
      [
        "type",
        "HTMLInputTypeAttribute",
        "否",
        [
          {
            code: '"text"',
          },
        ],
        [
          "输入类型；设为 ",
          {
            code: '"search"',
          },
          " 时在左侧展示搜索图标并留出内边距",
        ],
      ],
      ["value", "string | number", "否", "—", "受控模式下的输入值"],
      [
        "defaultValue",
        "string | number",
        "否",
        "—",
        "非受控模式下的初始输入值，不能与 value 同时使用",
      ],
      [
        "onChange",
        "ChangeEventHandler<HTMLInputElement>",
        "可编辑且受控时必填",
        "—",
        "输入内容变更时的回调",
      ],
      ["placeholder", "string", "否", "—", "内容为空时的占位提示文案"],
      [
        "inputMode",
        '"none" | "text" | "decimal" | "numeric" | "tel" | "search" | "email" | "url"',
        "否",
        "—",
        [
          "移动端软键盘类型提示（如数字输入用 ",
          {
            code: '"numeric"',
          },
          "）",
        ],
      ],
      [
        "readOnly",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        "只读状态（保留聚焦、复制与表单提交能力，不可修改）",
      ],
      [
        "disabled",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        "设置 disabled 或 aria-disabled 后禁用字段，跳过键盘聚焦和表单提交，搜索图标同步变灰",
      ],
      [
        "hidden",
        "boolean",
        "否",
        "—",
        [
          "设为 ",
          {
            code: "true",
          },
          " 时隐藏字段和搜索框容器，重新显示后保留已输入的内容",
        ],
      ],
      [
        "aria-label",
        "string",
        "否",
        "—",
        [
          "未绑定 ",
          {
            code: "<label>",
          },
          " 时提供无障碍名称",
        ],
      ],
      [
        "aria-invalid",
        'boolean | "true" | "false"',
        "否",
        "—",
        "标记校验失败状态，触发错误边框与焦点环样式",
      ],
      ["aria-describedby", "string", "否", "—", "关联错误提示元素的 ID"],
      [
        "className",
        "string",
        "否",
        "—",
        "附加到输入框外层元素的样式类名（搜索框同时作用于外层视觉容器）",
      ],
    ],
    note: [
      "其余原生 ",
      {
        code: "<input>",
      },
      " 属性透传至底层输入元素。",
    ],
  },
  dialog: {
    rows: [
      ["Dialog"],
      ["children", "ReactNode", "是", "—", "子元素或文字"],
      ["open", "boolean", "否", "—", "由调用方控制开关"],
      ["defaultOpen", "boolean", "否", "false", "非受控时的初始开关，不能与 open 同时使用"],
      ["onOpenChange", "(open: boolean) => void", "受控时必填", "—", "请求打开或关闭时通知调用方"],
      ["DialogTrigger"],
      ["children", "ReactNode", "是", "—", "子元素或文字"],
      ["asChild", "boolean", "否", "false", "将属性和行为传给唯一的子元素"],
      [
        "disabled",
        "boolean",
        "否",
        "false",
        "禁用操作，阻止子链接跳转。aria-disabled 也会阻止切换弹窗",
      ],
      ["aria-label", "string", "按需", "—", "为纯图标按钮提供可读名称"],
      ["className", "string", "否", "—", "补充或覆盖当前元素的样式"],
      ["DialogContent"],
      ["children", "ReactNode", "是", "—", "子元素或文字"],
      ["size", '"sm" | "md"', "否", "md", "最大宽度分别为 448px 和 512px"],
      [
        "aria-describedby",
        "string | undefined",
        "否",
        "关联描述",
        "省略 DialogDescription 时显式传入 undefined",
      ],
      [
        "onEscapeKeyDown",
        "(event: KeyboardEvent) => void",
        "否",
        "关闭",
        "可用 preventDefault() 拦截 Esc",
      ],
      [
        "onPointerDownOutside",
        "(event: PointerDownOutsideEvent) => void",
        "否",
        "关闭",
        "可用 preventDefault() 拦截外部按下",
      ],
      ["onOpenAutoFocus", "(event: Event) => void", "否", "自动聚焦", "打开时调整初始焦点"],
      ["onCloseAutoFocus", "(event: Event) => void", "否", "返回触发器", "关闭时调整焦点去向"],
      ["className", "string", "否", "—", "补充或覆盖当前元素的样式"],
      ["DialogHeader"],
      ["children", "ReactNode", "是", "—", "子元素或文字"],
      ["className", "string", "否", "—", "补充或覆盖当前元素的样式"],
      ["DialogTitle"],
      ["children", "ReactNode", "是", "—", "子元素或文字"],
      ["asChild", "boolean", "否", "false", "将属性和行为传给唯一的子元素"],
      ["className", "string", "否", "—", "补充或覆盖当前元素的样式"],
      ["DialogDescription"],
      ["children", "ReactNode", "是", "—", "子元素或文字"],
      ["asChild", "boolean", "否", "false", "将属性和行为传给唯一的子元素"],
      ["className", "string", "否", "—", "补充或覆盖当前元素的样式"],
      ["DialogFooter"],
      ["children", "ReactNode", "是", "—", "子元素或文字"],
      ["className", "string", "否", "—", "补充或覆盖当前元素的样式"],
      ["DialogClose"],
      ["children", "ReactNode", "是", "—", "子元素或文字"],
      ["asChild", "boolean", "否", "false", "将属性和行为传给唯一的子元素"],
      [
        "disabled",
        "boolean",
        "否",
        "false",
        "禁用操作，阻止子链接跳转。aria-disabled 也会阻止切换弹窗",
      ],
      ["aria-label", "string", "按需", "—", "为纯图标按钮提供可读名称"],
      ["className", "string", "否", "—", "补充或覆盖当前元素的样式"],
    ],
    note: "Dialog 固定使用模态模式。DialogHeader 和 DialogFooter 透传 div 属性，其余子组件透传对应的 Radix Dialog 属性。DialogContent 内置传送门与遮罩，不开放 asChild 和 forceMount。每个弹窗都应包含 DialogTitle。",
  },
  button: {
    rows: [
      [
        "variant",
        '"primary" | "ink" | "secondary" | "danger" | "tool" | "link"',
        "否",
        [
          {
            code: '"primary"',
          },
        ],
        "按钮操作语义外观",
      ],
      [
        "size",
        '"xs" | "sm" | "md" | "lg"',
        "否",
        [
          {
            code: '"md"',
          },
        ],
        "按钮高度、内边距与字号档位",
      ],
      [
        "shape",
        '"rect" | "pill" | "circle"',
        "否",
        [
          {
            code: '"rect"',
          },
        ],
        [
          "按钮轮廓形状（",
          {
            code: "circle",
          },
          " 为等宽高正圆）",
        ],
      ],
      [
        "asChild",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        [
          "通过 Radix ",
          {
            code: "Slot.Root",
          },
          " 将按钮样式与禁用拦截合并到唯一子元素（如",
          " ",
          {
            code: "<a>",
          },
          "）",
        ],
      ],
      [
        "type",
        '"button" | "submit" | "reset"',
        "否",
        [
          "原生默认 ",
          {
            code: '"submit"',
          },
        ],
        [
          "原生按钮行为类型；非提交操作建议显式传入 ",
          {
            code: '"button"',
          },
        ],
      ],
      [
        "disabled",
        "boolean",
        "否",
        [
          {
            code: "false",
          },
        ],
        [
          "禁用按钮；配合 ",
          {
            code: "asChild",
          },
          " 渲染链接时会自动拦截激活并转为",
          " ",
          {
            code: 'aria-disabled="true"',
          },
        ],
      ],
      [
        "aria-disabled",
        'boolean | "true" | "false"',
        "否",
        "—",
        "保持可聚焦的禁用语义，同时拦截点击与回车/空格激活",
      ],
      [
        "aria-pressed",
        'boolean | "mixed"',
        "否",
        "—",
        [
          "切换按钮按下状态（可配合 ",
          {
            code: "aria-pressed:*",
          },
          " 样式）",
        ],
      ],
      ["aria-label", "string", "否", "—", "纯图标按钮必需的无障碍可读名称"],
      [
        "onClick",
        "MouseEventHandler<HTMLButtonElement> | MouseEventHandler<HTMLElement>",
        "否",
        "—",
        "点击或键盘激活时触发。asChild 模式下事件来自子元素",
      ],
      [
        "children",
        "ReactNode",
        "asChild 时必填",
        "—",
        "按钮文案或图标内容。asChild 时传入单个元素",
      ],
      ["className", "string", "否", "—", "附加到按钮元素的样式类名"],
    ],
    note: [
      "其余原生 ",
      {
        code: "<button>",
      },
      " 属性透传至底层按钮或 Slot 子元素。",
    ],
  },
};
