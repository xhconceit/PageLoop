import { createIcon } from "./icons.js";

const pens = [
  ["pen", "钢笔"],
  ["pencil", "铅笔"],
  ["marker", "荧光笔"],
];
const drawingTools = [
  ["select", "框选", "box-select"],
  ["pen", "画笔", "pen-tool"],
  ["marker", "荧光笔", "highlighter"],
  ["shapes", "图形", "ink-figures"],
  ["text", "文字", "type"],
  ["eraser", "橡皮擦", "eraser"],
];
const shapes = [
  ["rect", "矩形", "square"],
  ["ellipse", "圆形", "circle"],
  ["arrow", "箭头", "move-up-right"],
  ["line", "直线", "minus"],
];
const colors = [
  ["correction", "朱红"],
  ["reference", "蓝色"],
  ["emphasis", "青绿"],
  ["marker", "黄色"],
  ["text", "墨色"],
];

function button(label, icon, text = false) {
  const node = document.createElement("button");
  node.type = "button";
  node.className = "btn btn--tool";
  node.setAttribute("aria-label", label);
  if (icon) {
    node.append(createIcon(icon));
    if (!text) {
      node.classList.add("pdf-ink-icon");
    }
  }
  if (text) {
    const caption = document.createElement("span");
    caption.textContent = label;
    node.append(caption);
  }
  return node;
}

function focusableButtons(container) {
  return [...container.querySelectorAll("button:enabled")].filter((item) => item.checkVisibility());
}

function group(name, className) {
  const node = document.createElement("div");
  node.className = className;
  node.setAttribute("role", "group");
  node.setAttribute("aria-label", name);
  return node;
}

function panel(trigger, id, label) {
  const menu = group(label, "popover-panel pdf-ink-menu");
  menu.id = id;
  menu.classList.add(`${id}-panel`);
  menu.popover = "auto";
  trigger.setAttribute("popovertarget", id);
  const heading = document.createElement("h3");
  heading.className = "popover-label";
  heading.textContent = label;
  menu.append(heading);
  menu.addEventListener("toggle", (event) => {
    if (event.newState === "open") {
      const items = focusableButtons(menu);
      const first = items.find((item) => item.getAttribute("aria-pressed") === "true") ?? items[0];
      first?.focus({ preventScroll: true });
    }
  });
  menu.addEventListener("keydown", (event) => {
    if (!event.target.matches("button") || event.isComposing || event.defaultPrevented) {
      return;
    }
    const items = focusableButtons(event.target.parentElement);
    const current = items.indexOf(event.target);
    const next = {
      ArrowLeft: current - 1,
      ArrowUp: current - 1,
      ArrowRight: current + 1,
      ArrowDown: current + 1,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      items.at(next % items.length).focus();
    }
  });
  return menu;
}

function slider(name, min, max, step, value, unit, update) {
  const label = document.createElement("label");
  const control = document.createElement("input");
  control.type = "range";
  control.min = String(min);
  control.max = String(max);
  control.step = String(step);
  control.value = String(value);
  control.setAttribute("aria-label", name);
  const readout = document.createElement("output");
  function sync() {
    readout.value = control.value + unit;
    control.setAttribute("aria-valuetext", readout.value);
    update(control.valueAsNumber);
  }
  sync();
  control.addEventListener("input", sync);
  label.append(name, control, readout);
  return label;
}

function createHelp() {
  const help = document.createElement("div");
  help.id = "pdf-area-help";
  help.popover = "auto";
  help.className = "popover-panel pdf-area-help";
  help.tabIndex = -1;
  help.setAttribute("role", "group");
  help.setAttribute("aria-label", "批注帮助");
  const hint = document.createElement("p");
  hint.append(
    "用画笔直接书写，或先框选再标注。",
    document.createElement("br"),
    "框选时轻点选整页，拖动边角调整大小。",
  );
  const keys = document.createElement("dl");
  for (const [action, shortcut] of [
    ["选取整页", "⌘ / Ctrl + A"],
    ["移动选区", "方向键"],
    ["调整大小", "Shift + 方向键"],
    ["确认选区", "Enter"],
    ["取消选区或退出", "Esc"],
  ]) {
    const label = document.createElement("dt");
    label.textContent = action;
    const value = document.createElement("dd");
    const key = document.createElement("kbd");
    key.textContent = shortcut;
    value.append(key);
    keys.append(label, value);
  }
  help.append(hint, keys);
  return help;
}

function toolStrip(select, shapeButton) {
  const strip = group("批注工具", "pdf-ink-tools");
  for (const [key, label, icon] of drawingTools) {
    if (key === "shapes") {
      strip.append(shapeButton);
      continue;
    }
    const item = button(label, icon);
    item.dataset.tool = key;
    item.addEventListener("click", () => select(key));
    strip.append(item);
  }
  strip.addEventListener("keydown", (event) => {
    const tools = focusableButtons(strip);
    const at = tools.indexOf(event.target);
    const next = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: tools.length - 1 }[
      event.key
    ];
    if (Number.isInteger(next)) {
      event.preventDefault();
      tools.at(next % tools.length).focus({ preventScroll: true });
    }
  });
  return strip;
}

function command(label) {
  const item = button(label, "check", true);
  item.className = "btn btn--primary pdf-ink-confirm";
  return item;
}

function actionButton(key, label, icon, showLabel = false) {
  const item = key === "save" ? command("保存") : button(label, icon, showLabel);
  item.setAttribute("aria-label", label);
  item.dataset.action = key;
  if (key === "recognize" || key === "note") {
    item.setAttribute("aria-haspopup", "dialog");
  }
  return item;
}

function areaActions(onAction) {
  const actions = group("框选操作", "pdf-area-actions");
  actions.hidden = true;
  actions.append(
    actionButton("note", "写笔记", "message-square"),
    actionButton("copy", "复制图片", "copy"),
    actionButton("clear", "取消选区", "close"),
    actionButton("save", "保存标注", "check"),
  );
  for (const item of actions.children) {
    item.addEventListener("click", () => onAction(item.dataset.action));
  }
  return actions;
}

function optionMenu(trigger, id, label) {
  const menu = panel(trigger, id, label);
  menu.classList.add("pdf-ink-options");
  function choose(item, run) {
    item.addEventListener("click", () => {
      menu.hidePopover();
      trigger.focus({ preventScroll: true });
      run();
    });
    menu.append(item);
  }
  return { menu, choose };
}

function shapePicker(trigger, select) {
  const { menu, choose } = optionMenu(trigger, "pdf-ink-figures", "图形工具");
  for (const [key, label, icon] of shapes) {
    const item = button(label, icon, true);
    item.dataset.tool = key;
    choose(item, () => select(key));
  }
  return menu;
}

function otherTools(trigger, select, history, onAction) {
  const { menu, choose } = optionMenu(trigger, "pdf-ink-more", "更多操作");
  const help = createHelp();
  const redo = button("重做", "redo-2", true);
  redo.classList.add("pdf-ink-redo");
  choose(redo, () => history(true));
  for (const [key, label, icon] of [
    ["marker", "荧光笔", "highlighter"],
    ["move", "移动笔迹", "move"],
  ]) {
    const item = button(label, icon, true);
    item.dataset.tool = key;
    choose(item, () => select(key));
  }
  for (const [key, label, icon] of [
    ["copy", "复制图片", "copy"],
    ["recognize", "识别文字", "scan-text"],
  ]) {
    choose(actionButton(key, label, icon, true), () => onAction(key));
  }
  const pageNote = button("本页笔记", "message-square", true);
  pageNote.dataset.pageAction = "page-note";
  pageNote.setAttribute("aria-haspopup", "dialog");
  choose(pageNote, () => onAction("page-note"));
  choose(button("批注帮助", "circle-question", true), () => {
    help.showPopover({ source: trigger });
    help.focus({ preventScroll: true });
  });
  return { menu, help, redo };
}

export function inkToolbar(brush, select, history, { onDone, onAction }) {
  const toolbar = group("批注编辑器", "pdf-ink-toolbar");
  const controls = group("批注操作", "pdf-ink-controls");
  const shapeButton = button("图形", "ink-figures");
  const figures = shapePicker(shapeButton, select);
  const strip = toolStrip(select, shapeButton);
  const style = button("笔触设置");
  const swatch = document.createElement("span");
  swatch.className = "pdf-ink-dot";
  style.prepend(swatch);
  const undo = button("撤销", "undo-2");
  const redo = button("重做", "redo-2");
  redo.classList.add("pdf-ink-redo");
  const pageNoteBtn = button("本页笔记", "message-square");
  pageNoteBtn.dataset.pageAction = "page-note";
  pageNoteBtn.setAttribute("aria-haspopup", "dialog");
  pageNoteBtn.addEventListener("click", () => onAction("page-note"));
  const more = button("更多", "ellipsis");
  more.classList.add("pdf-ink-more-btn");
  const options = otherTools(more, select, history, onAction);
  const done = command("完成");
  style.classList.add("pdf-ink-style", "pdf-ink-icon");
  done.classList.add("pdf-ink-done");
  undo.addEventListener("click", () => history(false));
  redo.addEventListener("click", () => history(true));
  done.addEventListener("click", onDone);

  const settings = panel(style, "pdf-ink-style", "笔触");
  const tools = group("画笔类型", "pdf-ink-pens");
  for (const [key, label] of pens) {
    const item = button(label, null, true);
    item.dataset.tool = key;
    item.addEventListener("click", () => select(key));
    tools.append(item);
  }
  const palette = group("颜色", "pdf-ink-colors");
  for (const [key, label] of colors) {
    const item = button(label);
    item.title = label;
    item.dataset.ink = key;
    const dot = document.createElement("span");
    dot.className = "pdf-ink-dot";
    item.append(dot);
    item.addEventListener("click", () => {
      brush.color = key;
      if (["move", "eraser", "select"].includes(brush.tool)) {
        select("pen");
      }
      syncBrush();
    });
    palette.append(item);
  }
  settings.append(
    tools,
    palette,
    slider("粗细", 1, 10, 1, brush.weight, "", (value) => {
      brush.weight = value;
    }),
    slider("透明度", 10, 100, 5, brush.alpha, "%", (value) => {
      brush.alpha = value;
    }),
  );
  controls.append(undo, redo, pageNoteBtn, more);
  const floating = document.createElement("div");
  floating.className = "pdf-ink-float";
  const actions = areaActions(onAction);
  floating.append(
    strip,
    style,
    controls,
    done,
    actions,
    figures,
    settings,
    options.menu,
    options.help,
  );
  toolbar.append(floating);

  function syncBrush() {
    const tool = brush.tool;
    const shape = shapes.find(([key]) => key === tool);
    shapeButton.setAttribute("aria-pressed", String(Boolean(shape)));
    shapeButton.replaceChildren(createIcon(shape?.[2] ?? "ink-figures"));
    more.setAttribute("aria-pressed", String(tool === "move"));
    more.replaceChildren(createIcon(tool === "move" ? "move" : "ellipsis"));
    swatch.dataset.ink = brush.color;
    for (const item of toolbar.querySelectorAll("[data-tool]")) {
      const current = item.parentElement === strip && tool === "pencil" ? "pen" : tool;
      item.setAttribute("aria-pressed", String(item.dataset.tool === current));
    }
    for (const item of palette.children) {
      item.setAttribute("aria-pressed", String(item.dataset.ink === brush.color));
    }
  }

  function syncHistory(page) {
    undo.disabled = !page?.past.length;
    redo.disabled = !page?.future.length;
    options.redo.disabled = redo.disabled;
  }

  syncBrush();
  syncHistory();
  return { toolbar, floating, actions, syncBrush, syncHistory };
}
