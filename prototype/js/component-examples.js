import { componentDocs } from "./component-docs.js";
import { afterDialogExit, openModalDialog, requestCloseDialog } from "./dialog.js";
import { createIcon } from "./icons.js";
import { attachImeEnterGuard } from "./ime.js";
import { enhanceSelect } from "./selection.js";

function el(tag, className = "", ...children) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  node.append(...children);
  return node;
}

function button(label, action, style = "secondary") {
  const btn = el("button", `btn btn--${style}`, label);
  btn.type = "button";
  btn.disabled = !action;
  if (action) {
    btn.addEventListener("click", action);
  }
  return btn;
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
  host.append(el("h3", "example-props", "Props"));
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
  const group = el("div", "expander");
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "分栏显隐控件");
  const value = el("code");
  const status = el("span", "example-note", el("code", "", "collapsed"), ": ", value);
  status.setAttribute("role", "status");
  const sides = ["left", "right"];
  const labels = ["向左", "向右"];
  const update = (active) => {
    group.dataset.collapsed = active || "";
    value.textContent = active || "null";
    for (const [i, btn] of [...group.children].entries()) {
      btn.hidden = active === sides[i];
      btn.firstElementChild.classList.toggle("icon--sm", Boolean(active));
      btn.firstElementChild.classList.toggle("icon--xs", !active);
      btn.title = labels[i] + (active ? "恢复双栏" : "收起");
      btn.setAttribute("aria-label", btn.title);
      btn.setAttribute("aria-expanded", String(!active));
    }
  };
  for (const side of sides) {
    const btn = button(createIcon(`chevron-${side}`, { size: "xs" }), () => {
      const previous = group.dataset.collapsed;
      update(previous ? null : side);
      group.querySelector("button:not([hidden])").focus({ preventScroll: true });
    });
    btn.className = "expander__btn";
    group.append(btn);
  }
  update(null);
  host.append(el("div", "example-section__row", group, status));
}

function alignIndicator(list) {
  const marker = list.firstElementChild;
  const active = list.querySelector('[aria-selected="true"], [aria-pressed="true"]');
  marker.hidden = !active?.getClientRects().length;
  if (marker.hidden) {
    return;
  }
  const item = active.getBoundingClientRect();
  const bounds = list.getBoundingClientRect();
  const x = item.left - bounds.left - list.clientLeft + list.scrollLeft;
  const y = item.top - bounds.top - list.clientTop + list.scrollTop;
  marker.style.setProperty("--_x", `${x}px`);
  marker.style.setProperty("--_y", `${y}px`);
  marker.style.setProperty("--_width", `${item.width}px`);
  marker.style.setProperty("--_height", `${item.height}px`);
}

let tabSequence = 0;
function segmented({
  tabs,
  labels,
  name,
  vertical = false,
  disabled = false,
  primary = false,
  variant = "solid",
  shape = "pill",
  size = "md",
}) {
  const indicator = el("span", "example-indicator");
  indicator.hidden = true;
  indicator.setAttribute("aria-hidden", "true");
  const list = el("div", "example-segments", indicator);
  const wrap = el("div", "example-choice", list);
  Object.assign(list.dataset, { variant, shape, size });
  list.setAttribute("role", tabs ? "tablist" : "group");
  list.setAttribute("aria-label", name);
  if (tabs) {
    list.setAttribute("aria-orientation", vertical ? "vertical" : "horizontal");
  }
  list.dataset.vertical = String(vertical);
  const pressed = tabs ? "aria-selected" : "aria-pressed";
  const items = [];
  const panels = [];
  let pointerInput = false;
  const id = `example-${++tabSequence}`;
  const select = (index) => {
    items.forEach((item, i) => {
      item.setAttribute(pressed, String(i === index));
      item.tabIndex = i === index ? 0 : -1;
      if (tabs) {
        panels[i].hidden = i !== index;
      }
    });
    alignIndicator(list);
  };
  for (const [i, label] of labels.entries()) {
    const btn = button(label, () => select(i));
    btn.className = "example-segment";
    btn.addEventListener("pointerdown", () => {
      pointerInput = true;
    });
    btn.addEventListener("blur", () => {
      pointerInput = false;
    });
    btn.disabled = disabled || (primary && i === labels.length - 1);
    items.push(btn);
    list.append(btn);
    if (tabs) {
      const panel = el("div", "example-tabpanel", label, "面板");
      panel.id = `${id}-panel-${i}`;
      panel.setAttribute("role", "tabpanel");
      panel.tabIndex = primary ? 0 : -1;
      btn.id = `${id}-tab-${i}`;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-controls", panel.id);
      panel.setAttribute("aria-labelledby", btn.id);
      panels.push(panel);
      wrap.append(panel);
    }
    btn.addEventListener("keydown", (event) => {
      if (!tabs && pointerInput && ["Home", "End"].includes(event.key)) {
        return;
      }
      pointerInput = false;
      const available = items.filter((item) => !item.disabled);
      const pos = available.indexOf(btn);
      const next = {
        Home: 0,
        End: available.length - 1,
        [vertical ? "ArrowUp" : "ArrowLeft"]: (pos + available.length - 1) % available.length,
        [vertical ? "ArrowDown" : "ArrowRight"]: (pos + 1) % available.length,
      }[event.key];
      if (next === undefined) {
        return;
      }
      event.preventDefault();
      const active = available[next];
      select(items.indexOf(active));
      active.focus();
    });
  }
  select(disabled ? -1 : 0);
  return wrap;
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
    cells.push(segmented({ tabs, labels, name, vertical, variant, shape, size }));
  }
  if (!tabs && first) {
    cells.push([segmented({ tabs, labels, name: `${variant} 禁用`, variant, disabled: true }), 4]);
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
    const arrow = button(
      createIcon(`chevron-${direction}`),
      () => move(right),
      "tool btn--sm btn--circle",
    );
    arrow.setAttribute("aria-label", `${right ? "向右" : "向左"}浏览 ${label}`);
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
  const indicators = new ResizeObserver((entries) => {
    const lists = new Set(entries.map(({ target }) => target.closest(".example-segments")));
    for (const list of lists) {
      alignIndicator(list);
    }
  });
  for (const item of root.querySelectorAll(".example-segments, .example-segment")) {
    indicators.observe(item);
  }
  signal.addEventListener("abort", () => indicators.disconnect(), { once: true });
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
  host.append(
    segmented({
      tabs,
      primary: true,
      name: tabs ? "标签页示例" : "时间单位",
      labels: tabs ? ["基本信息", "详情", "预览", "禁用"] : ["日", "周", "月", "年"],
    }),
  );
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
  for (const [index, title] of ["默认文案", "自定义文案 · 按住连翻", "空状态"].entries()) {
    let page = [3, 1, 0][index];
    const value = el("span");
    value.tabIndex = -1;
    value.setAttribute("role", "status");
    value.setAttribute("aria-atomic", "true");
    const status = el("span", "pager__status", value);
    if (page) {
      // 末页文案决定读数列宽，保证翻页按钮不会随数字字宽移动。
      const measure = el("span", "", index === 1 ? "第 5 / 5 项" : "5 / 5 页");
      measure.setAttribute("aria-hidden", "true");
      status.prepend(measure);
    }
    const move = (step) => {
      page = Math.max(1, Math.min(5, page + step));
      sync();
    };
    const controls = [-1, 1].map((step) => {
      const btn = button(
        createIcon(step < 0 ? "chevron-left" : "chevron-right", { size: "xs" }),
        () => move(step),
        "tool btn--xs btn--circle",
      );
      const unit = index === 1 ? "项" : "页";
      btn.setAttribute("aria-label", (step < 0 ? "上一" : "下一") + unit);
      if (index === 1) {
        btn.title = `${btn.getAttribute("aria-label")}（按住连续翻页）`;
        let timer;
        const repeat = () => {
          if (!btn.isConnected || !btn.checkVisibility() || btn.disabled) {
            return;
          }
          move(step);
          timer = setTimeout(repeat, 150);
        };
        btn.addEventListener("pointerdown", (event) => {
          if (event.button !== 0) {
            return;
          }
          btn.setPointerCapture(event.pointerId);
          timer = setTimeout(repeat, 400);
        });
        btn.addEventListener("lostpointercapture", () => clearTimeout(timer));
      }
      return btn;
    });
    function sync() {
      const labels = [`${page} / 5 页`, `第 ${page} / 5 项`, "暂无页码"];
      value.textContent = labels[index];
      for (const [i, btn] of controls.entries()) {
        const disabled = !page || page === [1, 5][i];
        if (disabled && btn === document.activeElement) {
          value.focus({ preventScroll: true });
        }
        btn.disabled = disabled;
      }
    }
    sync();
    const nav = el("nav", "pager", controls[0], status, controls[1]);
    nav.setAttribute("aria-label", ["默认分页", "自定义文案分页", "空状态分页"][index]);
    wrap.append(el("div", "example-column", el("span", "example-note", title), nav));
  }
  host.append(wrap);
}

function progressBar(value, show, size) {
  const track = el("span", "progress__track", el("span", "progress__fill"));
  const bar = el("div", "progress", track);
  bar.dataset.size = size;
  bar.setAttribute("role", "progressbar");
  bar.setAttribute("aria-label", `${size} 进度${value}${show ? "（百分比）" : ""}`);
  bar.setAttribute("aria-valuemax", "5");
  bar.setAttribute("aria-valuenow", String(value));
  bar.style.setProperty("--_ratio", `${value * 20}%`);
  if (show) {
    bar.append(el("span", "progress__label", String(value * 20), "%"));
  }
  return bar;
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
        cells.push(progressBar(value, show, size));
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
    const sample = badge
      ? el("span", `badge badge--${variant}`, label)
      : el(
          "div",
          `banner banner--${variant}`,
          createIcon(variant === "error" ? "close" : "check"),
          el("div", "", label),
        );
    if (!badge) {
      sample.setAttribute("role", variant === "error" ? "alert" : "status");
    }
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
        createIcon({ x: "close", file: "file-text" }[name] || name),
        el("code", "", name),
      ),
    );
  }
  host.append(gallery);
  const sizes = ["sm", "md", "lg", "xl"];
  const body = table(host, "Icon 尺寸对照", [["size", 1, 4]], sizes).createTBody();
  row(
    body,
    sizes.map((size, index) => {
      const icon = createIcon("upload", { size: ["xs", "sm", "lg", "xl"][index] });
      if (size === "xl") {
        icon.removeAttribute("aria-hidden");
        icon.setAttribute("role", "img");
        icon.setAttribute("aria-label", "上传教材");
      }
      return icon;
    }),
  );
}

function checks(host, radio) {
  const group = el(radio ? "fieldset" : "div", "example-column");
  const disabled = el(
    radio ? "fieldset" : "div",
    "example-column example-note",
    el(radio ? "legend" : "span", "", radio ? "整组禁用" : "禁用"),
  );
  const add = (parent, text, checked, locked) => {
    const input = el("input");
    input.type = radio ? "radio" : "checkbox";
    input.name = parent === disabled ? "disabled-example" : "choices";
    input.checked = checked;
    input.disabled = locked;
    input.value = text;
    parent.append(el("label", "example-control", input, text));
    return input;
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

function bindValidation(input, error, message, isInvalid = (value) => !value.trim()) {
  error.textContent = message;
  const check = () => {
    const invalid = isInvalid(input.value);
    input.setAttribute("aria-invalid", String(invalid));
    error.setAttribute("aria-hidden", String(!invalid));
    if (invalid) {
      input.setAttribute("aria-describedby", error.id);
    } else {
      input.removeAttribute("aria-describedby");
    }
  };
  input.addEventListener(input instanceof HTMLSelectElement ? "change" : "input", check);
  check();
}

function exampleField(sample, i) {
  const { type, name, values, placeholders, auto, label, message } = sample;
  const multiline = type === "textarea";
  const control = el(multiline ? "textarea" : "input", multiline ? "textarea" : "input");
  control.readOnly = i === 1;
  control.disabled = i === 2;
  control.value = values[i];
  control.placeholder = placeholders?.[i] || "";
  if (multiline) {
    control.rows = auto ? 3 : 2;
    control.classList.toggle("example-auto", Boolean(auto));
  } else {
    control.type = type;
  }
  if (i || !label) {
    control.setAttribute("aria-label", name + ["", "（只读）", "（禁用）"][i]);
    if (type === "search") {
      return el("span", "example-search", createIcon("search", { size: "xs" }), control);
    }
    return control;
  }
  const error = el("p", "field__error");
  error.id = multiline ? "message-error" : "quantity-error";
  if (multiline) {
    bindValidation(control, error, message);
  } else {
    control.inputMode = "numeric";
    bindValidation(control, error, message, (value) => !/^\d+$/.test(value) || Number(value) > 32);
  }
  return el("div", "example-field", el("label", "", label, control), error);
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
    const select = el("select", "select");
    select.disabled = disabled;
    select.required = !disabled;
    if (!disabled) {
      select.add(new Option("选择颜色", ""));
    }
    select.add(new Option("红色", "red", true, true));
    select.add(new Option("绿色", "green"));
    select.add(new Option("蓝色", "blue"));
    if (!disabled) {
      const gray = new Option("灰色（禁用）", "gray");
      gray.disabled = true;
      select.add(gray);
    }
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

function dialogs(host, sample) {
  const open = button("打开弹窗", () => openModalDialog(sample, { trigger: open }), "primary");
  let name = "阅读笔记";
  const rename = button("重命名", () => {
    const dialog = el("dialog", "dialog dialog--sm");
    dialog.setAttribute("closedby", "any");
    dialog.setAttribute("aria-label", "重命名");
    const input = el("input", "input");
    input.required = true;
    input.value = name;
    const error = el("p", "field__error");
    error.id = "example-name-error";
    error.textContent = "请至少输入一个非空白字符。";
    const check = () => {
      const invalid = !input.value.trim();
      input.setAttribute("aria-invalid", String(invalid));
      if (invalid) {
        input.setAttribute("aria-describedby", error.id);
      } else {
        input.removeAttribute("aria-describedby");
      }
      error.setAttribute("aria-hidden", String(!invalid));
      return !invalid;
    };
    input.addEventListener("input", check);
    check();
    const save = () => {
      if (!check()) {
        input.focus();
        return;
      }
      name = input.value.trim();
      requestCloseDialog(dialog);
    };
    attachImeEnterGuard(input, save);
    const desc = el("p", "dialog-description", "输入新名称，取消将保留原名称。");
    desc.id = "rename-description";
    dialog.setAttribute("aria-describedby", desc.id);
    dialog.append(
      el("div", "dialog__header", el("h2", "dialog__title", "重命名"), desc),
      el("div", "rename-field", el("label", "", "名称", input), error),
      el(
        "div",
        "dialog__footer",
        button("取消", () => requestCloseDialog(dialog)),
        button("保存", save, "primary"),
      ),
    );
    host.append(dialog);
    dialog.addEventListener("close", () => afterDialogExit(dialog, () => dialog.remove()), {
      once: true,
    });
    openModalDialog(dialog, { trigger: rename, initialFocus: input });
    input.select();
  });
  host.append(
    el("div", "example-section__row example-dialogs", open, rename, button("已禁用", null)),
  );
}

function exampleButton(variant, shape, size) {
  const style = `${variant} btn--${size} btn--${shape}`;
  const btn = button(
    shape === "circle"
      ? "＋"
      : variant === "link" && size === "md" && shape === "rect"
        ? "查看尺寸"
        : "按钮",
    () => btn.focus({ preventScroll: true }),
    style,
  );
  if (shape === "circle") {
    btn.setAttribute("aria-label", `${variant} 圆形按钮（${size}）`);
  }
  return btn;
}

function buttons(host) {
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
      cells.push([button("禁用", null, variant), 3]);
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

export function buildExample(host, key, sample) {
  examples[key](host, sample);
}
