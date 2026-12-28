import { createIcon } from "./icons.js";
import { getState, setPdfDisplay, setReadingFontSize } from "./store.js";

export const FONT_OPTIONS = [
  { key: "sm", label: "小" },
  { key: "md", label: "标准" },
  { key: "lg", label: "大" },
  { key: "xl", label: "特大" },
];

const modes = [
  { key: "original", label: "原版阅读", icon: "book-open", hint: "保留原图和排版" },
  { key: "text", label: "文字重排", icon: "file-text", hint: "可调字号，扫描页在本机识别" },
];
const scales = [
  { key: "fit", label: "适合整页", hint: "整页显示，随窗口自动缩放" },
  { key: "width", label: "适合宽度", hint: "页面宽度适应阅读区" },
  { key: "custom", label: "自定义", hint: "手动调节缩放比例" },
];
const effects = [
  { key: "slide", label: "平移", hint: "两页并排，一起移动" },
  { key: "cover", label: "覆盖", hint: "新页从侧面滑入，盖住当前页" },
  { key: "none", label: "无动画", hint: "直接切换到新页" },
];

function segment(heading, options, choose, { showHeading = true } = {}) {
  const section = document.createElement("div");
  section.className = showHeading ? "pdf-setting" : "pdf-reading-mode";
  if (showHeading) {
    const title = document.createElement("p");
    title.className = "popover-label";
    title.textContent = heading;
    section.append(title);
  }
  const group = document.createElement("div");
  group.className = "demo-segment";
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", heading);
  const buttons = options.map(({ key, label, icon, hint }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "demo-segment__btn";
    if (icon) {
      button.append(createIcon(icon));
    }
    button.append(label);
    if (hint) {
      button.title = hint;
    }
    button.addEventListener("click", () => choose(key));
    group.append(button);
    return button;
  });
  group.addEventListener("keydown", (event) => {
    if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey) {
      return;
    }
    const index = buttons.indexOf(event.target);
    const last = buttons.length - 1;
    const next = {
      ArrowLeft: index ? index - 1 : last,
      ArrowUp: index ? index - 1 : last,
      ArrowRight: index === last ? 0 : index + 1,
      ArrowDown: index === last ? 0 : index + 1,
      Home: 0,
      End: last,
    }[event.key];
    if (Number.isInteger(next)) {
      event.preventDefault();
      buttons[next].focus();
    }
  });
  section.append(group);
  return {
    section,
    sync(value) {
      const active = options.findIndex((item) => item.key === value);
      buttons.forEach((button, i) => {
        button.setAttribute("aria-pressed", String(i === active));
        button.tabIndex = i === active ? 0 : -1;
      });
    },
  };
}

function checkRow(label, icon, change) {
  const row = document.createElement("label");
  row.className = "pdf-display-toggle";
  const text = document.createElement("span");
  text.textContent = label;
  const input = document.createElement("input");
  input.type = "checkbox";
  input.addEventListener("change", () => change(input.checked));
  row.append(createIcon(icon), text, input);
  return { row, input };
}

export function createPdfDisplayMenu({ onVisibility }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn--tool btn--sm pdf-display-anchor-btn";
  button.setAttribute("aria-label", "显示设置");
  button.append(
    createIcon("sliders-horizontal"),
    "显示",
    createIcon("chevron-down", { size: "xs" }),
  );
  const popover = document.createElement("div");
  popover.id = "reader-pdf-display-popover";
  popover.className = "popover-panel popover-panel--pdf-display";
  popover.popover = "auto";
  popover.setAttribute("role", "group");
  popover.setAttribute("aria-label", "PDF 显示设置");
  button.setAttribute("popovertarget", popover.id);

  // 原版和整页沿用现有的渲染模式，文字重排期间记住离开时的缩放方式。
  let paperMode = "original";
  let customZoom = "125%";
  let customSelected = false;
  const mode = segment(
    "阅读模式",
    modes,
    (key) => {
      const pdfMode = key === "text" ? key : paperMode;
      if (pdfMode !== getState().pdfMode) {
        setPdfDisplay({ pdfMode });
      }
    },
    { showHeading: false },
  );
  const scale = segment("页面缩放", scales, (key) => {
    if (key === "fit") {
      setPdfDisplay({ pdfMode: "fit" });
      return;
    }
    customSelected = key === "custom";
    setPdfDisplay({ pdfMode: "original", pdfZoom: customSelected ? customZoom : "100%" });
  });
  const custom = document.createElement("label");
  custom.className = "pdf-zoom-control";
  const range = document.createElement("input");
  range.type = "range";
  range.min = "75";
  range.max = "200";
  range.setAttribute("aria-label", "自定义缩放比例");
  const amount = document.createElement("output");
  range.addEventListener("input", () => {
    customZoom = `${range.value}%`;
    setPdfDisplay({ pdfZoom: customZoom });
  });
  custom.append(range, amount);
  scale.section.append(custom);

  const effect = segment("翻页效果", effects, (pdfEffect) => setPdfDisplay({ pdfEffect }));
  const reduced = document.createElement("p");
  reduced.className = "pdf-motion-hint t-caption";
  reduced.textContent = "系统已开启减少动态效果，翻页时无动画";
  effect.section.append(reduced);
  const night = checkRow("夜间纸张", "moon", (pdfNight) => setPdfDisplay({ pdfNight }));
  const ink = checkRow("显示手写批注", "eye", onVisibility);
  ink.input.checked = true;
  const font = segment("正文字号", FONT_OPTIONS, setReadingFontSize);
  const options = document.createElement("div");
  options.className = "pdf-mode-options";
  options.append(scale.section, font.section);
  const paper = document.createElement("div");
  paper.className = "pdf-paper-tools";
  const toggles = document.createElement("div");
  toggles.className = "pdf-display-toggles";
  toggles.append(night.row, ink.row);
  paper.append(effect.section, toggles);
  popover.append(mode.section, options, paper);
  popover.addEventListener("toggle", (event) => {
    if (event.newState === "open") {
      mode.section.querySelector('[aria-pressed="true"]')?.focus();
    }
  });

  return {
    button,
    popover,
    showPaper() {
      if (getState().pdfMode === "text") {
        setPdfDisplay({ pdfMode: paperMode });
      }
    },
    setVisible(visible) {
      ink.input.checked = visible;
    },
    sync(state) {
      const text = state.pdfMode === "text";
      // 退出的控件立即离开焦点顺序，保留布局供收起过渡使用。
      scale.section.inert = text;
      paper.inert = text;
      font.section.inert = !text;
      mode.sync(text ? "text" : "original");
      if (text) {
        custom.inert = true;
        font.sync(state.readingFontSize);
        return;
      }
      paperMode = state.pdfMode;
      if (state.pdfZoom !== "100%") {
        customZoom = state.pdfZoom;
        customSelected = true;
      }
      const key = paperMode === "fit" ? "fit" : customSelected ? "custom" : "width";
      scale.sync(key);
      custom.inert = key !== "custom";
      range.value = String(Number.parseInt(customZoom, 10));
      range.setAttribute("aria-valuetext", customZoom);
      amount.value = customZoom;
      effect.sync(state.pdfEffect);
      night.input.checked = state.pdfNight;
    },
  };
}
