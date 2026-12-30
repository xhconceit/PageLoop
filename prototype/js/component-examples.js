import { componentDocs } from "./component-docs.js";
import { attachImeEnterGuard } from "./ime.js";
import { setRouteLink } from "./router.js";
import {
  bindValidation,
  createBadge,
  createBanner,
  createButton,
  createCheckbox,
  createDialog,
  createExpander,
  createIcon,
  createInput,
  createPager,
  createProgress,
  createRadio,
  createSegments,
  createSelect,
  createTabs,
  createTextarea,
  enhanceSelect,
  openModalDialog,
  requestCloseDialog,
} from "./ui/index.js";

function el(tag, className = "", ...children) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  node.append(...children);
  return node;
}

function row(parent, cells, rowHeaders = 0) {
  const header = parent.tagName === "THEAD";
  const tr = parent.insertRow();
  for (const value of cells) {
    appendCell(tr, value, header, tr.cells.length < rowHeaders);
  }
}

function appendCell(tr, value, header, heading) {
  const [content, rowSpan = 1, colSpan = 1] = Array.isArray(value) ? value : [value];
  const label = heading && typeof content === "string" ? el("code", "", content) : content;
  const cell = el(header || heading ? "th" : "td", "", label);
  cell.rowSpan = rowSpan;
  cell.colSpan = colSpan;
  if (header) {
    cell.scope = colSpan > 1 ? "colgroup" : "col";
  } else if (heading) {
    cell.scope = colSpan > 1 || rowSpan > 2 ? "rowgroup" : "row";
  }
  tr.append(cell);
}

function table(host, label, columns, sizes = []) {
  const grid = el("table", "example-table");
  grid.setAttribute("aria-label", label);
  const head = grid.createTHead();
  row(head, columns);
  if (sizes.length) {
    row(head, sizes);
  }
  const wrap = el("div", "example-overflow", grid);
  host.append(wrap);
  return grid;
}

function inlineDescription(value) {
  if (!Array.isArray(value)) {
    return value;
  }
  const text = document.createDocumentFragment();
  for (const part of value) {
    text.append(typeof part === "string" ? part : el("code", "", ...[part.code].flat()));
  }
  return text;
}

export function appendProps(host, key) {
  const { rows, note } = componentDocs[key];
  host.append(el("h3", "example-props", "React 组件参数"));
  const grid = table(host, `${key[0].toUpperCase()}${key.slice(1)} Props`, [
    "Prop",
    "类型",
    "必填",
    "默认值",
    "说明",
  ]);
  grid.classList.add("example-table--props");
  let body = grid.createTBody();
  for (const props of rows) {
    if (props.length === 1) {
      if (body.rows.length) {
        body = grid.createTBody();
      }
      row(body, [[props[0], 1, 5]], 1);
    } else {
      row(
        body,
        props.map((value, index) => (index < 2 ? el("code", "", value) : inlineDescription(value))),
        1,
      );
      if (props[2] === "否") {
        body.rows[body.rows.length - 1].cells[2].className = "example-note";
      }
    }
  }
  host.append(el("p", "example-note", inlineDescription(note)));
}

function expander(host) {
  const value = el("code", "", "null");
  const status = el("span", "example-note", el("code", "", "collapsed"), ": ", value);
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const control = createExpander({
    onCollapsedChange: (side) => {
      value.textContent = side ?? "null";
    },
  });
  host.append(el("div", "example-section__row", control, status));
}

function choiceExample(tabs, labels, options, disableLast = false) {
  const items = labels.map((label, index) => ({
    value: label,
    label,
    disabled: disableLast && index === labels.length - 1,
    panel: tabs ? `${label}面板` : undefined,
  }));
  const create = tabs ? createTabs : createSegments;
  return create({ items, defaultValue: options.disabled ? undefined : labels[0], ...options });
}

function choiceRow(body, tabs, labels, variant, vertical, shape) {
  const first = !vertical && shape === "pill";
  const cells = first ? [[variant, 4]] : [];
  if (shape === "pill") {
    cells.push([vertical ? "vertical" : "horizontal", 2]);
  }
  cells.push(shape);
  const headers = cells.length;
  for (const size of ["sm", "md"]) {
    const name = `${variant} ${vertical ? "竖排" : "横排"} ${shape} ${size}`;
    const orientation = vertical ? "vertical" : "horizontal";
    cells.push(choiceExample(tabs, labels, { label: name, orientation, variant, shape, size }));
  }
  if (!tabs && first) {
    const example = choiceExample(tabs, labels, { label: `${variant} 禁用`, variant, disabled: true });
    cells.push([example, 4]);
  }
  row(body, cells, headers);
}

function addScrollControls(grid, tabs) {
  const viewport = grid.parentElement;
  viewport.id = tabs ? "tab-styles" : "segment-styles";
  const controls = el("div", "example-pan", el("span", "t-caption", "左右滑动查看全部列"));
  const label = grid.getAttribute("aria-label");
  const samples = () => [...grid.tBodies[0].rows[0].cells].slice(3);
  const stopAt = (cell) => cell.offsetLeft;
  const move = (right) => {
    const stops = samples().map(stopAt);
    viewport.scrollLeft = right
      ? (stops.find((x) => x > viewport.scrollLeft + 1) ?? viewport.scrollWidth)
      : (stops.findLast((x) => x < viewport.scrollLeft - 1) ?? 0);
  };
  for (const direction of ["left", "right"]) {
    const right = direction === "right";
    const arrow = createButton(
      {
        variant: "tool",
        size: "sm",
        shape: "circle",
        label: `${right ? "向右" : "向左"}浏览 ${label}`,
        onClick: () => move(right),
      },
      createIcon(`chevron-${direction}`),
    );
    arrow.setAttribute("aria-controls", viewport.id);
    controls.append(arrow);
  }
  viewport.before(controls);
}

export function observeExamples(root, signal) {
  for (const label of root.querySelectorAll(".example-selects label")) {
    const { trigger } = enhanceSelect(label.nextElementSibling, { signal });
    trigger.id = label.htmlFor;
  }
  for (const bar of root.querySelectorAll(".example-pan")) {
    const viewport = bar.nextElementSibling;
    const [left, right] = bar.querySelectorAll("button");
    const sync = () => {
      left.setAttribute("aria-disabled", String(viewport.scrollLeft <= 1));
      right.setAttribute(
        "aria-disabled",
        String(viewport.scrollWidth - viewport.clientWidth - viewport.scrollLeft <= 1),
      );
    };
    viewport.addEventListener("scroll", sync, { signal });
    let compact = false;
    const observer = new ResizeObserver(() => {
      if (!viewport.clientWidth) {
        return;
      }
      const wasCompact = compact;
      compact =
        viewport.clientWidth <
        parseFloat(getComputedStyle(root).getPropertyValue("--container-dialog-sm"));
      bar.hidden = !compact;
      if (compact !== wasCompact) {
        const matrix = viewport.querySelector("table");
        const cell = matrix.tBodies[0].rows[0].cells[3];
        viewport.scrollLeft = compact ? cell.offsetLeft : 0;
      }
      if (viewport.contains(document.activeElement)) {
        document.activeElement
          .closest("td")
          ?.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
      sync();
    });
    observer.observe(viewport);
    signal.addEventListener("abort", () => observer.disconnect(), { once: true });
  }
}

function compareChoices(host, tabs) {
  const label = tabs ? "标签页示例" : "时间单位";
  const mainLabels = tabs ? ["基本信息", "详情", "预览", "禁用"] : ["日", "周", "月", "年"];
  host.append(choiceExample(tabs, mainLabels, { label }, true));
  const fields = [
    ["variant", 2],
    ["orientation", 2],
    ["shape", 2],
    ["size", 1, 2],
  ];
  if (!tabs) {
    fields.push(["disabled", 2]);
  }
  const grid = table(host, tabs ? "Tabs 标签页类型对照" : "Segments 分段控件", fields, [
    "sm",
    "md",
  ]);
  grid.classList.add("example-table--choices");
  addScrollControls(grid, tabs);
  const examples = {
    solid: ["日", "周", "月"],
    outline: ["布局", "颜色", "字体"],
    elevated: ["选择", "画笔", "橡皮", "文本"],
  };
  for (const [variant, options] of Object.entries(examples)) {
    const labels = tabs ? ["常规", "通知", "隐私"] : options;
    const body = grid.createTBody();
    for (const vertical of [false, true]) {
      for (const shape of ["pill", "rect"]) {
        choiceRow(body, tabs, labels, variant, vertical, shape);
      }
    }
  }
}

function pager(host) {
  const wrap = el("div", "example-section__row example-pagers");
  const add = (title, options) => {
    wrap.append(el("div", "example-column", el("span", "example-note", title), createPager(options)));
  };
  add("默认文案", { label: "默认分页", page: 3, total: 5 });
  add("自定义文案 · 按住连翻", {
    label: "自定义文案分页",
    page: 1,
    total: 5,
    repeatOnHold: true,
    labels: {
      previous: "上一项",
      next: "下一项",
      status: (page, total) => `第 ${page} / ${total} 项`,
    },
  });
  add("空状态", { label: "空状态分页", page: 0, total: 0 });
  host.append(wrap);
}

function progress(host) {
  const body = table(
    host,
    "进度条读数",
    [
      ["value", 2],
      ["showPercentage", 2],
      ["size", 1, 2],
    ],
    ["sm", "md"],
  ).createTBody();
  for (const value of [0, 3, 5]) {
    for (const show of [true, false]) {
      const cells = show ? [[String(value), 2], "true"] : ["false"];
      for (const size of ["sm", "md"]) {
        cells.push(
          createProgress({
            value,
            max: 5,
            size,
            showPercentage: show,
            label: `${size} 进度${value}${show ? "（百分比）" : ""}`,
          }),
        );
      }
      row(body, cells, show ? 2 : 1);
    }
  }
}

function feedback(host, badge) {
  const body = table(host, badge ? "徽标外观" : "反馈横幅外观", ["variant", "示例"]).createTBody();
  const labels = badge
    ? { neutral: "草稿", accent: "进行中", success: "已完成", error: "失败" }
    : { success: "更改已保存。", error: "保存失败，请重试。" };
  for (const [variant, label] of Object.entries(labels)) {
    const sample = badge ? createBadge({ variant }, label) : createBanner({ variant }, label);
    const name =
      variant === "neutral" ? inlineDescription([{ code: variant }, "（默认）"]) : variant;
    row(body, [name, sample], 1);
  }
}

function icons(host) {
  const gallery = el("ul", "example-gallery");
  gallery.setAttribute("aria-label", "内置图标列表");
  for (const name of [
    "book",
    "square-check",
    "pencil-line",
    "message-square",
    "search",
    "check",
    "x",
    "chevron-left",
    "chevron-right",
    "chevron-down",
    "plus",
    "trash",
    "upload",
    "file",
    "info",
    "moon",
    "square-menu",
    "sun",
    "panel-left",
    "circle-question",
  ]) {
    gallery.append(
      el(
        "li",
        "example-section__row",
        createIcon(name),
        el("code", "", name),
      ),
    );
  }
  host.append(gallery);
  const sizes = ["xs", "sm", "md", "lg", "xl"];
  const body = table(host, "Icon 尺寸对照", [["size", 1, sizes.length]], sizes).createTBody();
  row(
    body,
    sizes.map((size) => createIcon("upload", { size, label: size === "xl" ? "上传教材" : undefined })),
  );
}

function checks(host, radio) {
  const group = el(radio ? "fieldset" : "div", "example-column");
  const disabled = el(
    radio ? "fieldset" : "div",
    "example-column example-note",
    el(radio ? "legend" : "span", "", radio ? "整组禁用" : "禁用"),
  );
  const createChoice = radio ? createRadio : createCheckbox;
  const add = (parent, text, checked, locked) => {
    const { root, control } = createChoice({
      label: text,
      name: parent === disabled ? "disabled-example" : "choices",
      checked,
      disabled: locked,
      value: text,
    });
    parent.append(root);
    return control;
  };
  if (radio) {
    group.append(el("legend", "example-note", "单选组"));
    add(group, "选项 A", false, false);
    add(group, "选项 B", true, false);
    add(group, "选项 C（禁用）", false, true);
  } else {
    const all = add(group, "全选", false, false);
    const entries = el("div", "example-column example-options");
    group.append(entries);
    const items = ["教材", "练习", "笔记"].map((label, i) => add(entries, label, i === 0, false));
    const sync = () => {
      all.checked = items.every((input) => input.checked);
      all.indeterminate = !all.checked && items.some((input) => input.checked);
    };
    for (const item of items) {
      item.addEventListener("change", sync);
    }
    all.addEventListener("change", () => {
      for (const item of items) {
        item.checked = all.checked;
      }
      sync();
    });
    sync();
  }
  add(disabled, "未选（禁用）", false, true);
  add(disabled, "已选（禁用）", true, true);
  host.append(el("div", "example-section__row example-checks", group, disabled));
}

function exampleField(sample, i) {
  const { type, name, values, placeholders, auto, label, message } = sample;
  const multiline = type === "textarea";
  const props = {
    readOnly: i === 1,
    disabled: i === 2,
    value: values[i],
    placeholder: placeholders?.[i],
    label: i || !label ? name + ["", "（只读）", "（禁用）"][i] : undefined,
  };
  const { root, control } = multiline
    ? createTextarea(auto ? { ...props, minRows: 3, maxRows: 6 } : props)
    : createInput({ ...props, type });
  if (i || !label) {
    return root;
  }
  const error = el("p", "field__error");
  error.id = multiline ? "message-error" : "quantity-error";
  if (multiline) {
    bindValidation(control, error, message);
  } else {
    control.inputMode = "numeric";
    bindValidation(control, error, message, (value) => !/^\d+$/.test(value) || Number(value) > 32);
  }
  return el("div", "example-field", el("label", "", label, root), error);
}

function field(host, multiline) {
  const body = table(host, multiline ? "Textarea 多行文本域" : "Input 输入框", [
    ...(multiline ? ["minRows", "maxRows"] : ["type"]),
    "default",
    "readOnly",
    "disabled",
  ]).createTBody();
  const textareas = [
    {
      type: "textarea",
      name: "默认备注",
      values: ["多行文本", "多行文本", ""],
      placeholders: ["", "", "不可编辑"],
    },
    {
      type: "textarea",
      name: "自适应 · 3–6 行备注",
      auto: true,
      values: ["", "第一行\n第二行"],
      placeholders: ["输入留言"],
      label: "留言（必填）",
      message: "请填写留言。",
    },
  ];
  const inputs = [
    {
      type: "text",
      name: "数量",
      values: ["1", "1", "1"],
      label: "数量（0–32）",
      message: "请输入 0 到 32 之间的整数。",
    },
    {
      type: "search",
      name: "搜索关键词",
      values: ["", "蓝色", ""],
      placeholders: ["搜索关键词", "", "搜索不可用"],
    },
  ];
  for (const sample of multiline ? textareas : inputs) {
    appendFieldRow(body, sample, multiline);
  }
}

function appendFieldRow(body, sample, multiline) {
  const range = sample.auto ? ["3", "6"] : ["undefined", "undefined"];
  const cells = multiline ? range : [sample.type];
  for (const i of sample.values.keys()) {
    const element = exampleField(sample, i);
    cells.push(multiline && i === 2 ? [element, 2] : element);
  }
  row(body, cells, multiline ? 2 : 1);
}

function selects(host) {
  const group = el("div", "example-section__row example-selects");
  for (const disabled of [false, true]) {
    const options = [
      { label: "红色", value: "red" },
      { label: "绿色", value: "green" },
      { label: "蓝色", value: "blue" },
    ];
    if (!disabled) {
      options.unshift({ label: "选择颜色", value: "" });
      options.push({ label: "灰色（禁用）", value: "gray", disabled: true });
    }
    const { control: select } = createSelect({
      value: "red",
      options,
      disabled,
      required: !disabled,
    });
    const error = el("p", "field__error");
    if (!disabled) {
      error.id = "select-color-error";
      bindValidation(select, error, "请选择颜色。");
    }
    const label = el("label", "", disabled ? "禁用" : "颜色（必选）");
    label.htmlFor = disabled ? "select-color-disabled" : "select-color";
    const container = el("div", "example-field", label, select);
    if (!disabled) {
      container.append(error);
    }
    group.append(container);
  }
  host.append(group);
}

function dialogs(host) {
  const { dialog: sample } = createDialog({
    title: "使用提示",
    titleId: "sample-dialog-title",
    description: "按 Esc 或点击弹窗外部即可关闭。",
    descriptionId: "sample-dialog-hint",
    actions: [
      createButton({ variant: "primary", onClick: () => requestCloseDialog(sample) }, "知道了"),
    ],
  });
  const open = createButton(
    { variant: "primary", onClick: () => openModalDialog(sample, { trigger: open }) },
    "打开弹窗",
  );
  open.setAttribute("aria-haspopup", "dialog");

  let name = "阅读笔记";
  const { control: input } = createInput({ required: true, value: name });
  const error = el("p", "field__error");
  error.id = "example-name-error";
  const check = bindValidation(input, error, "请至少输入一个非空白字符。");
  const save = () => {
    if (!check()) {
      input.focus();
      return;
    }
    name = input.value.trim();
    requestCloseDialog(editor);
  };
  attachImeEnterGuard(input, save);
  const { dialog: editor } = createDialog({
    title: "重命名",
    size: "sm",
    closedBy: "closerequest",
    description: "输入新名称，取消将保留原名称。",
    descriptionId: "rename-description",
    content: [el("div", "rename-field", el("label", "", "名称", input), error)],
    actions: [
      createButton({ onClick: () => requestCloseDialog(editor) }, "取消"),
      createButton({ variant: "primary", onClick: save }, "保存"),
    ],
  });
  const rename = createButton({}, "重命名");
  rename.setAttribute("aria-haspopup", "dialog");
  rename.addEventListener("click", () => {
    input.value = name;
    check();
    openModalDialog(editor, { trigger: rename, initialFocus: input });
    input.select();
  });
  const disabled = createButton({ disabled: true }, "已禁用");
  host.append(el("div", "example-section__row example-dialogs", open, rename, disabled), sample, editor);
}

function exampleButton(variant, shape, size) {
  const circle = shape === "circle";
  const example = variant === "link" && size === "md" && shape === "rect";
  return createButton(
    { variant, shape, size, label: circle ? `${variant} 圆形按钮（${size}）` : undefined },
    circle ? createIcon("plus") : example ? "查看尺寸" : "按钮",
  );
}

function libraryButtons(host) {
  // 示例只维护自己的数量，移除操作不接触学习资料。
  let count = 2;
  const total = createBadge({});
  total.setAttribute("role", "status");
  total.setAttribute("aria-live", "polite");
  const add = createButton(
    { variant: "soft", shape: "pill", size: "xs", onClick: () => update(count + 1) },
    "添加一套",
  );
  const remove = createButton(
    {
      variant: "tool",
      tone: "danger",
      shape: "circle",
      size: "xs",
      label: "移除一套示例题库",
      onClick: () => update(count - 1),
    },
    createIcon("trash", { size: "xs" }),
  );
  const clear = createButton(
    { variant: "link", tone: "danger", size: "sm", onClick: () => update(0) },
    "清空示例",
  );
  const link = createButton({ as: "a", variant: "link-muted" }, "打开资料库");
  setRouteLink(link, "/library");

  function update(next) {
    count = next;
    total.textContent = `示例题库 ${count} 套`;
    if (!count && (document.activeElement === remove || document.activeElement === clear)) {
      add.focus({ preventScroll: true });
    }
    remove.disabled = !count;
    clear.disabled = !count;
  }
  update(count);
  const sample = (variant, option, control) =>
    el("div", "example-column", el("code", "", variant), el("code", "example-note", option), control);
  host.append(
    el("h3", "example-section__row", "资料库操作", total),
    el(
      "div",
      "example-section__row example-library-buttons",
      sample("soft", 'shape="pill"', add),
      sample("tool", 'tone="danger"', remove),
      sample("link", 'tone="danger"', clear),
      sample("link-muted", 'as="a"', link),
    ),
  );
}

function buttons(host) {
  libraryButtons(host);
  const sizes = ["xs", "sm", "md", "lg"];
  const grid = table(
    host,
    "Button 按钮",
    [
      ["variant", 2],
      ["shape", 2],
      ["size", 1, 4],
      ["disabled", 2],
    ],
    sizes,
  );
  grid.classList.add("example-table--buttons");
  for (const cell of grid.tHead.querySelectorAll("th")) {
    cell.replaceChildren(el("code", "", cell.textContent));
  }
  for (const variant of ["primary", "ink", "secondary", "danger", "tool", "link"]) {
    appendButtonGroup(grid.createTBody(), variant, sizes);
  }
}

function appendButtonGroup(body, variant, sizes) {
  for (const shape of ["rect", "pill", "circle"]) {
    const cells = shape === "rect" ? [[variant, 3], shape] : [shape];
    for (const size of sizes) {
      cells.push(exampleButton(variant, shape, size));
    }
    if (shape === "rect") {
      cells.push([createButton({ variant, disabled: true }, "禁用"), 3]);
    }
    row(body, cells, shape === "rect" ? 2 : 1);
  }
}

const examples = {
  expander,
  segments: (host) => compareChoices(host, false),
  tabs: (host) => compareChoices(host, true),
  pager,
  progress,
  banner: (host) => feedback(host, false),
  badge: (host) => feedback(host, true),
  icon: icons,
  checkbox: (host) => checks(host, false),
  radio: (host) => checks(host, true),
  textarea: (host) => field(host, true),
  input: (host) => field(host, false),
  select: selects,
  dialog: dialogs,
  button: buttons,
};

export function buildExample(host, key) {
  examples[key](host);
}
