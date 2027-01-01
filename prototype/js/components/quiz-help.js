import { setFeedbackRole } from "../ui/feedback.js";
import { AI_QUIZ_PROMPT, SAMPLE_QUIZ_TEMPLATE } from "../import-files.js";
import { createButton, createIcon, createTabs, createTextarea, setTabsValue } from "../ui/index.js";

function element(tag, className, ...children) {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...children);
  return node;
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
  const toggle = createButton({ variant: "link", size: "xs" });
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
  const trigger = createButton(
    { unstyled: true, className: "import-meta-link" },
    createIcon("circle-question", { size: "xs" }),
    "如何制作题库？",
  );
  const heading = element("h3", "quiz-help__heading", "制作题库");
  const dismiss = createButton(
    { variant: "tool", size: "xs", shape: "circle", label: "关闭题库制作帮助" },
    createIcon("close"),
  );
  const header = element("div", "quiz-help__header", heading, dismiss);
  const steps = element(
    "ol",
    "quiz-help__steps",
    element("li", "", "复制下方提示词，和教材一起发给 AI。"),
    element("li", "", "将返回的 JSON 保存为 .json 文件，在这里导入。"),
  );
  const { control: prompt } = createTextarea({
    className: "quiz-help__prompt",
    label: "AI 出题提示词",
    readOnly: true,
    value: AI_QUIZ_PROMPT.trim(),
  });
  const ai = element("div", "quiz-help__ai", steps, prompt);
  const manual = createManualView();
  const tabs = createTabs({
    label: "制作方式",
    className: "quiz-help__tabs",
    defaultValue: "ai",
    items: [
      { value: "ai", label: "AI 出题", panel: ai },
      { value: "manual", label: "手动编写", panel: manual.view },
    ],
    onValueChange: syncActions,
  });

  const note = element("span", "quiz-help__privacy");
  // 两个操作各自保留样式，切换标签时不继承另一按钮的颜色过渡。
  const copyPrompt = createButton({
    variant: "primary",
    className: "quiz-help__copy",
    label: "复制提示词",
  });
  const copyJson = createButton({ className: "quiz-help__copy", label: "复制 JSON" });
  const download = createButton(
    { variant: "primary" },
    createIcon("download", { size: "xs" }),
    "下载题库模板",
  );
  download.dataset.action = "download-tpl";
  const feedback = element("span", "sr-only");
  setFeedbackRole(feedback);
  const footer = element(
    "div",
    "quiz-help__footer",
    note,
    copyPrompt,
    copyJson,
    download,
    feedback,
  );
  const panel = element("section", "popover-panel quiz-help", header, tabs, footer);
  panel.popover = "auto";
  // 点击说明文字或留白时，让焦点留在帮助内，避免外层 dialog 误判为离开。
  panel.tabIndex = -1;
  panel.id = "quiz-help";
  panel.setAttribute("aria-label", heading.textContent);
  trigger.popoverTargetElement = panel;
  trigger.setAttribute("aria-controls", panel.id);
  dismiss.popoverTargetElement = panel;
  dismiss.popoverTargetAction = "hide";

  let pending;
  let timer;
  let manualReady = false;
  function resetCopy() {
    pending = null;
    window.clearTimeout(timer);
    const copy = ai.hidden ? copyJson : copyPrompt;
    copy.removeAttribute("aria-disabled");
    copy.removeAttribute("aria-busy");
    copy.replaceChildren(createIcon("copy", { size: "xs" }), copy.ariaLabel);
    note.textContent = "";
    if (!manual.code.hidden) {
      manual.title.textContent = "JSON 示例";
    }
    feedback.textContent = "";
  }

  function syncActions() {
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
    copy.setAttribute("aria-busy", "true");
    setFeedbackRole(feedback);
    const copied = await writeClipboard(copy === copyJson ? SAMPLE_QUIZ_TEMPLATE : prompt.value);
    // 切换视图或关闭浮层后，旧请求不能再改变选区或焦点。
    if (pending !== ticket || !panel.matches(":popover-open")) {
      return;
    }
    pending = null;
    copy.removeAttribute("aria-disabled");
    copy.removeAttribute("aria-busy");
    if (!copied) {
      setFeedbackRole(feedback, "alert");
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
      setTabsValue(tabs, "ai");
      syncActions();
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
