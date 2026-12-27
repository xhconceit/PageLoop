import { createIcon } from "../icons.js";
import { AI_QUIZ_PROMPT, SAMPLE_QUIZ_TEMPLATE } from "../import-files.js";

function element(tag, className, ...children) {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...children);
  return node;
}

function button(className, ...children) {
  const control = element("button", className, ...children);
  control.type = "button";
  return control;
}

async function writeClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function createFields() {
  const fields = element("dl", "quiz-help__fields");
  function field(name, text) {
    fields.append(element("dt", "", name), element("dd", "", text));
  }
  field("questions", "题目列表，至少包含 1 道题。");
  field("section", "含编号的完整小节标题，如「1.1 默认路由」，或 PDF 页码，如「第 1 页」。");
  field("prompt", "题干，每道题都要填写。");
  field("type", "单选、多选、填空、简答或论述。省略时默认为简答题。");
  field("options", "选择题的选项，按 A、B、C 等编号。");
  field("answer", "单选填一个编号，多选填编号数组。填空题按空位顺序填写答案数组。");
  field("referenceAnswer", "简答题和论述题必填的参考答案。");
  field("labels", "填空题可为每个空位命名。");
  field("quote", "可选，摘录能在对应章节定位的教材原文。");
  field("explanation", "可选，说明解题依据。");
  return fields;
}

function createManualView() {
  const fields = createFields();
  const note = element(
    "p",
    "quiz-help__note",
    "section 可填自定义章节名。无法唯一匹配教材小节时，可按章节名独立练习。",
  );
  note.id = "quiz-help-section-note";
  fields.setAttribute("aria-describedby", note.id);
  const code = element("pre", "import-example-pre");
  // 保留模板的缩进、转义和末尾换行，预览与复制、下载使用同一个字符串。
  for (const part of SAMPLE_QUIZ_TEMPLATE.split(/("[a-zA-Z]+")(?=:)/)) {
    code.append(part.startsWith('"') ? element("span", "quiz-help__key", part) : part);
  }
  const title = element("h4", "quiz-help__subtitle");
  title.id = "quiz-help-section";
  const toggle = button("btn btn--link btn--xs");
  const toolbar = element("div", "quiz-help__toolbar", title, toggle);
  const content = element("div", "quiz-help__content", fields, code);
  content.tabIndex = 0;
  content.id = "quiz-help-content";
  content.setAttribute("role", "region");
  content.setAttribute("aria-labelledby", title.id);
  toggle.setAttribute("aria-controls", content.id);
  const view = element("div", "quiz-help__manual", toolbar, content, note);
  function showCode(visible) {
    fields.hidden = visible;
    note.hidden = visible;
    code.hidden = !visible;
    title.textContent = visible ? "JSON 示例" : "字段说明";
    toggle.textContent = visible ? "返回字段说明" : "查看 JSON 示例";
    content.scrollTop = 0;
  }
  return { view, toggle, code, content, showCode, title };
}

export function createQuizHelp() {
  const trigger = button(
    "import-meta-link",
    createIcon("circle-question", { size: "xs" }),
    "如何制作题库？",
  );
  const heading = element("h3", "quiz-help__heading", "制作题库");
  const dismiss = button("btn btn--xs btn--tool btn--circle", createIcon("close"));
  dismiss.setAttribute("aria-label", "关闭题库制作帮助");
  const header = element("div", "quiz-help__header", heading, dismiss);
  const tablist = element("div", "quiz-help__tabs");
  tablist.setAttribute("role", "tablist");
  tablist.setAttribute("aria-label", "制作方式");

  const steps = element(
    "ol",
    "quiz-help__steps",
    element("li", "", "复制下方提示词，和教材一起发给 AI。"),
    element("li", "", "将返回的 JSON 保存为 .json 文件，在这里导入。"),
  );
  const prompt = element("textarea", "quiz-help__prompt");
  prompt.setAttribute("aria-label", "AI 出题提示词");
  prompt.readOnly = true;
  prompt.defaultValue = AI_QUIZ_PROMPT.trim();
  const ai = element("div", "quiz-help__ai", steps, prompt);
  const manual = createManualView();
  const views = [ai, manual.view];

  const note = element("span", "quiz-help__privacy");
  // 两个操作各自保留样式，切换标签时不继承另一按钮的颜色过渡。
  const copyPrompt = button("btn btn--primary quiz-help__copy");
  const copyJson = button("btn btn--secondary quiz-help__copy");
  copyPrompt.setAttribute("aria-label", "复制提示词");
  copyJson.setAttribute("aria-label", "复制 JSON");
  const download = button(
    "btn btn--primary",
    createIcon("download", { size: "xs" }),
    "下载题库模板",
  );
  download.dataset.action = "download-tpl";
  const feedback = element("span", "sr-only");
  feedback.setAttribute("aria-live", "polite");
  const footer = element(
    "div",
    "quiz-help__footer",
    note,
    copyPrompt,
    copyJson,
    download,
    feedback,
  );
  const panel = element("section", "popover-panel quiz-help", header, tablist, ...views, footer);
  panel.popover = "auto";
  // 点击说明文字或留白时，让焦点留在帮助内，避免外层 dialog 误判为离开。
  panel.tabIndex = -1;
  panel.id = "quiz-help";
  panel.setAttribute("aria-label", heading.textContent);
  trigger.popoverTargetElement = panel;
  trigger.setAttribute("aria-controls", panel.id);
  dismiss.popoverTargetElement = panel;
  dismiss.popoverTargetAction = "hide";

  const tabs = ["AI 出题", "手动编写"].map((name, i) => {
    const tab = button("tabs__btn", name);
    tab.id = `quiz-help-tab-${i}`;
    tab.setAttribute("role", "tab");
    const view = views[i];
    view.id = `quiz-help-panel-${i}`;
    view.setAttribute("role", "tabpanel");
    view.setAttribute("aria-labelledby", tab.id);
    tab.setAttribute("aria-controls", view.id);
    tab.addEventListener("click", () => select(i));
    tablist.append(tab);
    return tab;
  });

  let pending;
  let timer;
  let manualReady = false;
  function resetCopy() {
    pending = null;
    window.clearTimeout(timer);
    const copy = ai.hidden ? copyJson : copyPrompt;
    copy.removeAttribute("aria-disabled");
    copy.replaceChildren(createIcon("copy", { size: "xs" }), copy.ariaLabel);
    note.textContent = "";
    if (!manual.code.hidden) {
      manual.title.textContent = "JSON 示例";
    }
    feedback.textContent = "";
  }

  function select(index) {
    for (const [i, tab] of tabs.entries()) {
      tab.setAttribute("aria-selected", String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
      views[i].hidden = i !== index;
    }
    note.hidden = ai.hidden;
    copyPrompt.hidden = ai.hidden;
    copyJson.hidden = !ai.hidden;
    download.hidden = !ai.hidden;
    if (ai.hidden && !manualReady) {
      manual.showCode(false);
      manualReady = true;
    }
    resetCopy();
  }

  tablist.addEventListener("keydown", (event) => {
    const index = tabs.indexOf(event.target);
    const next = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (next === undefined || event.isComposing || event.altKey || event.metaKey || event.ctrlKey) {
      return;
    }
    event.preventDefault();
    select(next);
    tabs[next].focus();
  });

  manual.toggle.addEventListener("click", () => {
    resetCopy();
    manual.showCode(manual.code.hidden);
  });

  function selectForManualCopy() {
    if (ai.hidden) {
      manual.showCode(true);
      manual.content.focus({ preventScroll: true });
      window.getSelection().selectAllChildren(manual.code);
    } else {
      prompt.focus({ preventScroll: true });
      prompt.select();
      prompt.scrollTop = 0;
    }
    const hint = ai.hidden ? manual.title : note;
    hint.textContent = "已全选，请手动复制";
    feedback.textContent = "已全选，请按 ⌘C 或 Ctrl+C 手动复制。";
  }

  async function copyToClipboard(event) {
    const copy = event.currentTarget;
    if (pending || copy.hidden || !panel.matches(":popover-open")) {
      return;
    }
    resetCopy();
    const ticket = Symbol();
    pending = ticket;
    copy.setAttribute("aria-disabled", "true");
    const copied = await writeClipboard(copy === copyJson ? SAMPLE_QUIZ_TEMPLATE : prompt.value);
    // 切换视图或关闭浮层后，旧请求不能再改变选区或焦点。
    if (pending !== ticket || !panel.matches(":popover-open")) {
      return;
    }
    pending = null;
    copy.removeAttribute("aria-disabled");
    if (!copied) {
      selectForManualCopy();
      return;
    }
    copy.replaceChildren(createIcon("check", { size: "xs" }), "已复制");
    feedback.textContent = "已复制";
    timer = window.setTimeout(resetCopy, 2000);
  }
  copyPrompt.addEventListener("click", copyToClipboard);
  copyJson.addEventListener("click", copyToClipboard);

  panel.addEventListener("beforetoggle", (event) => {
    if (event.newState === "open") {
      manualReady = false;
      select(0);
    } else {
      pending = null;
      window.clearTimeout(timer);
    }
  });
  // 隐藏的滚动区没有布局。每次打开后，在对应标签首次显示时回到开头。
  panel.addEventListener("toggle", (event) => {
    if (event.newState === "open") {
      ai.scrollTop = 0;
      prompt.setSelectionRange(0, 0);
      prompt.scrollTop = 0;
    }
  });
  function close() {
    if (panel.matches(":popover-open")) {
      panel.hidePopover();
    }
  }
  return { trigger, panel, close };
}
