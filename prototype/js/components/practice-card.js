import { setFeedbackRole } from "../ui/feedback.js";
import { createIcon } from "../icons.js";
import { attachImeEnterGuard } from "../ime.js";
import { finishedAnswer, sourceLabel } from "../practice-navigation.js";
import { isSkippedAnswer, parseInlineBlanks, SKIPPED_ANSWER, validAnswerValue } from "../quiz.js";
import {
  cancelRetryQuestion,
  getMaterialById,
  saveStatus,
  selfEvaluateQuestion,
  startRetryQuestion,
  submitQuestion,
  updateDraft,
} from "../store.js";
import { buildAnswerPrompt } from "./pl-dialogs.js";
export const TYPE_LABELS = {
  single_choice: "单选题",
  multiple_choice: "多选题",
  fill_blank: "填空题",
  short_answer: "简答题",
  essay: "论述题",
};

function promptHeader(question) {
  const match = question.prompt.match(/^\s*【\s*#(\d+)\s+([^\s】]+)\s*】\s*/u);
  return match && match[1] === String(question.number) ? match : null;
}

export function displayTypeLabel(question) {
  const header = promptHeader(question);
  if (header && (header[2] === TYPE_LABELS[question.type] || question.type === "short_answer")) {
    return header[2];
  }
  return TYPE_LABELS[question.type] || "练习题";
}

function badgeTypeKey(question) {
  const label = displayTypeLabel(question);
  if (label.includes("判断")) {
    return "true_false";
  }
  if (label.includes("论述") || label.includes("分析") || label.includes("案例")) {
    return "essay";
  }
  if (label.includes("填空")) {
    return "fill_blank";
  }
  if (label.includes("多选")) {
    return "multiple_choice";
  }
  if (label.includes("单选")) {
    return "single_choice";
  }
  return question.type || "short_answer";
}

// 题卡和错题回看已显示题型徽章。题号一致且徽章已能体现该题型时，省略重复的【#题号 题型】前缀。
export function displayPrompt(question) {
  const header = promptHeader(question);
  if (header && (header[2] === TYPE_LABELS[question.type] || question.type === "short_answer")) {
    return question.prompt.slice(header[0].length) || question.prompt;
  }
  return question.prompt;
}

function element(tag, className = "", text = "") {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text) {
    node.textContent = text;
  }
  return node;
}

function button(text, variant, run) {
  const node = element("button", `btn ${variant}`, text);
  node.type = "button";
  node.addEventListener("click", run);
  return node;
}

function choicesText(question, keys) {
  const values = Array.isArray(keys) ? keys : [keys];
  return values.map((key) => `${key}　${question.options[key]}`).join("\n");
}

export function referenceText(question) {
  if (question.referenceAnswer) {
    return question.referenceAnswer;
  }
  if (question.type === "fill_blank") {
    return question.answer
      .map((part) => (Array.isArray(part) ? part.join(" 或 ") : part))
      .join("；");
  }
  return choicesText(question, question.answer);
}

export function submittedText(question, value) {
  if (question.options) {
    return choicesText(question, value);
  }
  if (Array.isArray(value)) {
    return value.map((item, index) => `第 ${index + 1} 空　${item}`).join("\n");
  }
  return value;
}

function advanceStep({ questions, answers }, number, next) {
  const pending = questions.find(
    (item) => item.number !== number && !finishedAnswer(answers[item.number]),
  );
  if (!next) {
    return pending && { number: pending.number, resume: true };
  }
  return pending || finishedAnswer(answers[number]) ? { number: next, resume: false } : null;
}

export function answerPromptButton(material, question, view) {
  const isReview = view === "review" || view === "mistake";
  const label = isReview ? "AI 讲解" : "AI 答题提示词";
  const trigger = button("AI", "btn--link btn--xs answer-ai", () => {
    const record = getMaterialById(material.id)?.answers[question.number];
    window.dispatchEvent(
      new CustomEvent("pl:open-ai-prompt", {
        detail: {
          title: label,
          description:
            "提交前请 AI 给提示，提交后请它讲解。复制前请核对题目和作答，PageLoop 不会自动发送内容。",
          content: buildAnswerPrompt(question, record, view),
          trigger,
        },
      }),
    );
  });
  trigger.prepend(createIcon("message-square", { size: "xs" }));
  trigger.append(element("span", "answer-ai__detail", isReview ? "讲解" : "答题提示词"));
  trigger.setAttribute("aria-label", label);
  trigger.setAttribute("aria-haspopup", "dialog");
  return trigger;
}

function comparisonLabel(comparing) {
  return comparing ? " · 自评对照" : "";
}

function syncComparisonLabel(card, comparing) {
  const badge = card.querySelector(".question-meta-bar > .question-type-badge");
  if (badge?.lastChild?.nodeType === Node.TEXT_NODE) {
    badge.lastChild.data = comparisonLabel(comparing);
  }
}

function addQuestionHeading(context) {
  const { card, material, question, candidate, record, isWritten, isSubmitted, independent, jump } =
    context;
  const metaBar = element("div", "question-meta-bar");
  const type = element("span", "question-type-badge", displayTypeLabel(question));
  type.dataset.questionType = badgeTypeKey(question);
  if (isWritten) {
    type.append(comparisonLabel(isSubmitted && record.result === "pending_eval"));
  }
  metaBar.append(type);
  if (!independent) {
    const source = element("span");
    source.append(
      element("span", "question-source-prefix", "教材"),
      sourceLabel(material, independent),
    );
    metaBar.append(source);
  }

  const prompt = element("h3", "question-prompt", displayPrompt(question));
  prompt.id = "practice-prompt";
  prompt.tabIndex = -1;
  card.append(metaBar);
  if (candidate) {
    const notice = element("div", "t-caption");
    notice.dataset.practicePosition = "";
    notice.setAttribute("role", "group");
    notice.setAttribute("aria-label", "确认上次的练习位置");
    const pending = [question, candidate]
      .filter((item) => material.answers[item.number]?.result === "pending_eval")
      .map((item) => item.number);
    const hint = pending.length ? `第 ${pending.join("、")} 题待自评。` : "";
    notice.append(
      element("p", "", `旧版题序有两种可能，请确认上次的位置。${hint}`),
      button(`留在第 ${question.number} 题`, "btn--link btn--sm", () => jump(question.number)),
      button(`切到第 ${candidate.number} 题`, "btn--link btn--sm", () => jump(candidate.number)),
    );
    card.append(notice);
  }
  card.append(prompt);
}

function appendSelfEvaluation(context) {
  const { card, material, question, record, advance, jump, locate } = context;
  const skipped = isSkippedAnswer(record);
  const dl = element("dl", "answer-compare");
  dl.setAttribute("aria-label", skipped ? "参考答案" : "自评对照");
  dl.tabIndex = -1;
  const refHeading = element("dt", "", "参考答案");
  refHeading.append(answerPromptButton(material, question, "review"));
  if (!skipped) {
    dl.append(element("dt", "", "我的作答"), element("dd", "", record.submitted));
  }
  dl.append(refHeading, element("dd", "", question.referenceAnswer));
  card.append(dl);

  const actions = element("div", "question-actions");
  appendReadButton(actions, record, locate);
  card.append(actions);
  if (record.result === "pending_eval") {
    const autoAdvance = advance && !advance.resume;
    const right = button(autoAdvance ? "我答对了，下一题" : "我答对了", "btn--success", () => {
      selfEvaluateQuestion(material.id, question.number, "correct");
      if (autoAdvance) {
        jump(advance.number);
      }
    });
    right.prepend(createIcon("check", { size: "xs" }));
    actions.prepend(
      right,
      button("我答错了", "btn--link btn--sm", () =>
        selfEvaluateQuestion(material.id, question.number, "wrong"),
      ),
      button("重新作答", "btn--link btn--sm", () =>
        startRetryQuestion(material.id, question.number),
      ),
    );
  } else {
    updateAssessment(context);
  }
}

function updateAssessment(context) {
  const { card, record, material, question } = context;
  syncComparisonLabel(card, false);
  const correct = record.result === "correct";
  const skipped = isSkippedAnswer(record);
  const actions = card.querySelector(".question-actions");
  const read = actions.querySelector(".answer-read");
  if (read) {
    read.textContent = readLabel(record);
  }

  // 自评后替换评分选项。改评时保留状态和焦点所在的按钮，只更新后续操作。
  let badge = actions.querySelector(".answer-badge");
  let change = actions.querySelector(".answer-reassess");
  if (!badge) {
    badge = element("span", "answer-badge");
    setFeedbackRole(badge);
    change = button("", "btn--link-muted btn--sm answer-reassess", () => {
      const next = card.dataset.result === "correct" ? "wrong" : "correct";
      selfEvaluateQuestion(material.id, question.number, next);
    });
    actions.prepend(badge);
    actions.insertBefore(change, read);
  }
  badge.className = correct ? "answer-badge answer-success" : "answer-badge answer-error";
  badge.replaceChildren(
    createIcon(correct ? "check" : "close", { size: "xs" }),
    skipped ? "未作答" : correct ? "答对" : "答错",
  );
  change.hidden = skipped;
  change.textContent = correct ? "改评为答错" : "改评为答对";

  while (badge.nextElementSibling !== change) {
    badge.nextElementSibling.remove();
  }
  const steps = document.createDocumentFragment();
  if (context.finished) {
    const completed = element("span", "answer-complete", "本组练习已完成");
    setFeedbackRole(completed);
    steps.append(completed);
  }
  appendRetry(steps, context);
  change.before(steps);
}

function readLabel() {
  return "回看原文";
}

function appendReadButton(actions, record, locate) {
  if (!locate) {
    return;
  }
  const locateBtn = document.createElement("button");
  locateBtn.type = "button";
  locateBtn.className = "btn btn--link btn--sm reading-source-link answer-read";
  locateBtn.textContent = readLabel(record);
  locateBtn.addEventListener("click", locate);
  actions.append(locateBtn);
}

function createChoiceSet(question, single) {
  const group = element("fieldset", "choice-set");
  group.setAttribute("aria-labelledby", "practice-prompt");
  const list = element("div", single ? "choice-list choice-list--single" : "choice-list");
  list.setAttribute("role", single ? "radiogroup" : "group");
  list.setAttribute("aria-label", single ? "单选题选项" : "多选题选项");
  for (const [key, text] of Object.entries(question.options)) {
    const label = element("label", "choice-item");
    const input = element("input", "choice-item__input");
    input.id = `choice-${question.number}-${list.childElementCount}`;
    input.type = single ? "radio" : "checkbox";
    input.name = `question-${question.number}`;
    input.value = key;
    label.htmlFor = input.id;
    label.append(
      element("span", "choice-item__key", key),
      element("span", "choice-item__text", text),
      input,
    );
    list.append(label);
  }
  group.append(list);
  return group;
}

function choiceFields({ card, material, question, record, isSubmitted }) {
  const single = question.type === "single_choice";
  const value = isSubmitted ? record.submitted : record.draft;
  const selected = new Set(single ? [value] : value);
  const group = card.querySelector(".choice-set") ?? createChoiceSet(question, single);
  const current = () => (single ? group.querySelector("input:checked")?.value : [...selected]);
  group.disabled = isSubmitted;
  for (const input of group.querySelectorAll("input")) {
    input.checked = selected.has(input.value);
  }
  // 先更新选项，再由表单处理冒泡的 input 并同步提交按钮。
  group.oninput = ({ target }) => {
    if (target.checked) {
      selected.add(target.value);
    } else {
      selected.delete(target.value);
    }
    updateDraft(material.id, question.number, current());
  };
  if (!group.parentNode) {
    card.append(group);
  }
  return current;
}

function blankStatus(record, isSubmitted, locked, idx) {
  if (locked) {
    return "correct";
  }
  if (!isSubmitted || !Array.isArray(record.blankResults)) {
    return "";
  }
  if (record.blankResults[idx] === true) {
    return "correct";
  }
  return record.blankResults[idx] === false ? "wrong" : "";
}

function advanceOrSubmit(inputs, idx, handleSubmit) {
  if (inputs[idx]?.value.trim()) {
    const next =
      inputs.find((el, i) => i > idx && !el.disabled && !el.value.trim()) ??
      inputs.find((el) => !el.disabled && !el.value.trim());
    if (next) {
      next.focus();
      return;
    }
  }
  handleSubmit();
}

function createBlankInput({
  question,
  values,
  idx,
  label,
  isSubmitted,
  locked,
  status,
  inline,
  onEdit,
  onEnter,
}) {
  const input = document.createElement("input");
  input.id = `q-${question.number}-blank-${idx}`;
  input.type = "text";
  input.className = inline ? "answer-input inline-blank__input" : "answer-input";
  input.value = values[idx] || "";
  input.disabled = isSubmitted || locked;
  input.autocomplete = "off";
  if (inline) {
    input.placeholder = label || (values.length > 1 ? `第 ${idx + 1} 空` : "输入答案");
  } else {
    input.placeholder = label ? `输入${label}…` : `输入第 ${idx + 1} 空答案…`;
  }
  const base = label ? `第 ${idx + 1} 空：${label}` : `第 ${idx + 1} 空`;
  input.setAttribute("aria-label", locked ? `${base}，已答对` : base);
  if (status) {
    input.dataset.blankState = status;
  }
  if (status === "wrong") {
    input.setAttribute("aria-invalid", "true");
    input.setAttribute("aria-describedby", "answer-message");
  }
  input.addEventListener("input", () => {
    values[idx] = input.value;
    onEdit();
  });
  attachImeEnterGuard(input, onEnter);
  return input;
}

function createInlineBlank(input, idx, count, status) {
  const wrapper = document.createElement("span");
  wrapper.className = "inline-blank";
  if (status) {
    wrapper.dataset.blankState = status;
  }
  if (count > 1) {
    const indexBadge = element("span", "inline-blank__index", String(idx + 1));
    indexBadge.setAttribute("aria-hidden", "true");
    wrapper.append(indexBadge);
  }
  wrapper.append(input);
  if (status === "correct" || status === "wrong") {
    const mark = element("span", "inline-blank__mark");
    mark.setAttribute("aria-hidden", "true");
    mark.append(createIcon(status === "correct" ? "check" : "close", { size: "xs" }));
    wrapper.append(mark);
  }
  return wrapper;
}

function renderInlineBlanks({ promptEl, segments, blanks, makeInput }) {
  promptEl.classList.add("question-prompt--inline-blanks");
  const fragment = document.createDocumentFragment();
  for (const segment of segments) {
    if (segment.type === "text") {
      fragment.append(segment.text);
      continue;
    }
    const { input, status } = makeInput(segment.index, true);
    fragment.append(createInlineBlank(input, segment.index, blanks.length, status));
  }
  promptEl.replaceChildren(fragment);
}

function renderStandaloneBlanks({ card, question, blanks, lockedBlanks, makeInput }) {
  const stack = document.createElement("div");
  stack.className = "answer-blanks";
  blanks.forEach((lbl, idx) => {
    const field = document.createElement("div");
    field.className = "answer-blank";
    const label = document.createElement("label");
    label.className = "answer-blank-label";
    label.htmlFor = `q-${question.number}-blank-${idx}`;
    label.append("第 ", String(idx + 1), " 空", lbl ? ` · ${lbl}` : "");
    if (lockedBlanks[idx]) {
      label.append(element("span", "answer-success", " · 已答对"));
    }
    const { input } = makeInput(idx, false);
    field.append(label, input);
    stack.append(field);
  });
  card.append(stack);
}

function blankFields({ card, material, question, record, isSubmitted }, handleSubmit) {
  const blanks = question.answer.map((_, index) => question.labels?.[index]);
  const source = isSubmitted ? record.submitted : record.draft;
  const values = blanks.map((_, index) => (Array.isArray(source) ? (source[index] ?? "") : ""));
  const lockedBlanks =
    record.retrying && Array.isArray(record.lockedBlanks) ? record.lockedBlanks : [];
  const inputs = [];
  const onEdit = () => updateDraft(material.id, question.number, [...values]);
  const makeInput = (idx, inline) => {
    const locked = Boolean(lockedBlanks[idx]);
    const status = blankStatus(record, isSubmitted, locked, idx);
    const input = createBlankInput({
      question,
      values,
      idx,
      label: blanks[idx],
      isSubmitted,
      locked,
      status,
      inline,
      onEdit,
      onEnter: () => {
        if (!isSubmitted) {
          advanceOrSubmit(inputs, idx, handleSubmit);
        }
      },
    });
    inputs[idx] = input;
    return { input, status };
  };

  const promptEl = card.querySelector(".question-prompt");
  const segments = parseInlineBlanks(displayPrompt(question), blanks.length);
  if (segments && promptEl) {
    renderInlineBlanks({ promptEl, segments, blanks, makeInput });
  } else {
    promptEl?.classList.remove("question-prompt--inline-blanks");
    renderStandaloneBlanks({ card, question, blanks, lockedBlanks, makeInput });
  }
  return () => inputs.map((el) => el.value);
}

const DRAFT_STATUS = {
  session: "草稿仅在本次会话保留",
  saving: "",
  saved: "",
  failed: "草稿尚未保存",
};

export function syncDraftStatus(root) {
  const status = root.querySelector("[data-draft-status]");
  if (status) {
    const text = DRAFT_STATUS[saveStatus()] ?? "";
    status.textContent = text;
    status.hidden = !text;
  }
}

function writtenField({ card, material, question, record }) {
  const essay = question.type === "essay" || badgeTypeKey(question) === "essay";
  const editor = element("div", "answer-editor");
  const textarea = element(
    "textarea",
    essay ? "answer-input answer-essay" : "answer-input answer-short",
  );
  textarea.setAttribute("aria-label", "我的作答");
  textarea.rows = essay ? 7 : 5;
  textarea.placeholder = essay ? "写下你的论述要点，可分条作答…" : "用自己的话回答…";
  textarea.defaultValue = record.draft ?? "";
  if (!essay) {
    // 先让浏览器按编辑前的高度滚到光标，再按新内容调整行数。
    textarea.addEventListener("beforeinput", () => {
      textarea.style.setProperty("--_input-height", `${textarea.offsetHeight}px`);
      requestAnimationFrame(() => textarea.style.removeProperty("--_input-height"));
    });
  }

  const draft = element("div", "answer-draft");
  const status = element("span");
  const count = element("span", "answer-count");
  draft.append(status, count);
  function showDraft() {
    const length = Array.from(textarea.value.trim()).length;
    draft.toggleAttribute("data-empty", length === 0);
    count.replaceChildren(length ? `${length} 字` : "");
    const statusText = length ? (DRAFT_STATUS[saveStatus()] ?? "") : "";
    status.toggleAttribute("data-draft-status", length > 0);
    status.textContent = statusText;
    status.hidden = !statusText;
  }
  showDraft();
  textarea.addEventListener("input", () => {
    updateDraft(material.id, question.number, textarea.value);
    showDraft();
  });
  editor.append(textarea, draft);
  card.append(editor);
  return () => textarea.value;
}

function answerFields(context, submit) {
  switch (context.question.type) {
    case "single_choice":
    case "multiple_choice":
      return choiceFields(context);
    case "fill_blank":
      return blankFields(context, submit);
    default:
      return writtenField(context);
  }
}

function submitAnswer({ question, card, material, validationErr }, value) {
  if (!validAnswerValue(question, value)) {
    const field =
      [...card.querySelectorAll("input:not(:disabled),textarea")].find((el) => !el.value.trim()) ??
      card.querySelector("input:not(:disabled)");
    validationErr.textContent =
      question.type === "fill_blank" ? "请填写每一个空位后再提交。" : "请先完成作答后再提交。";
    field?.setAttribute("aria-invalid", "true");
    field?.setAttribute("aria-describedby", validationErr.id);
    field?.focus();
    return;
  }
  submitQuestion(material.id, question.number, value);
}

function appendSubmit(
  actions,
  { question, record, card, material, validationErr, isWritten },
  getCurrentValue,
  handleSubmit,
) {
  const submitBtn = document.createElement("button");
  submitBtn.type = "submit";
  submitBtn.className = "btn btn--primary";
  submitBtn.textContent = isWritten ? "对照答案" : "提交答案";
  let revealBtn = null;
  if (isWritten && !record.retrying) {
    revealBtn = button("不会，直接看答案", "btn--link-muted btn--sm answer-reveal", () => {
      submitQuestion(material.id, question.number, SKIPPED_ANSWER, { skipped: true });
    });
  }
  const syncSubmission = () => {
    const canSubmit = validAnswerValue(question, getCurrentValue());
    submitBtn.disabled = !canSubmit;
    if (revealBtn) {
      revealBtn.hidden = canSubmit;
    }
    validationErr.textContent = "";
    for (const el of card.querySelectorAll('[aria-describedby="practice-answer-error"]')) {
      el.removeAttribute("aria-invalid");
      el.removeAttribute("aria-describedby");
    }
  };
  card.oninput = syncSubmission;
  syncSubmission();
  card.onsubmit = (event) => {
    event.preventDefault();
    if (!submitBtn.disabled) {
      handleSubmit();
    }
  };
  actions.append(submitBtn);
  if (revealBtn) {
    actions.append(revealBtn);
  }
  if (record.retrying) {
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn--link btn--sm answer-cancel";
    cancelBtn.textContent = "取消重答";
    cancelBtn.addEventListener("click", () => cancelRetryQuestion(material.id, question.number));
    actions.append(cancelBtn);
  }
}

function appendRetry(actions, { material, question, advance, jump }) {
  const hasNext = Boolean(advance);
  if (hasNext) {
    actions.append(
      button(advance.resume ? "继续未完成题" : "下一题", "btn--primary", () =>
        jump(advance.number),
      ),
    );
  }
  actions.append(
    button("重新作答", hasNext ? "btn--link btn--sm reading-source-link" : "btn--primary", () =>
      startRetryQuestion(material.id, question.number),
    ),
  );
}

function incorrectText(question, record, comparison) {
  const missed = record.blankResults?.flatMap((correct, index) => (correct ? [] : [index + 1]));
  const message = missed?.length ? `第 ${missed.join("、")} 空回答有误` : "回答有误";
  return !comparison && question.explanation ? `${message}。${question.explanation}` : message;
}

function choiceSummary(selected, expected) {
  const missing = expected.filter((key) => !selected.includes(key));
  const extra = selected.filter((key) => !expected.includes(key));
  const summary = [`已选 ${selected.join("、")}`];
  if (missing.length) {
    summary.push(`漏选 ${missing.join("、")}`);
  }
  if (extra.length) {
    summary.push(`多选 ${extra.join("、")}`);
  }
  return summary.join("，");
}

function showFeedback({ record, question, finished }) {
  const correct = record.result === "correct";
  const comparison = !correct && question.type === "multiple_choice";
  const explanation = correct && question.explanation;
  const feedback = element("div", "answer-feedback");
  feedback.tabIndex = -1;
  const banner = element(
    "div",
    correct ? "answer-banner answer-success" : "answer-banner answer-error",
  );
  banner.id = "answer-message";
  setFeedbackRole(banner, correct ? "status" : "alert");
  const text = element(
    "div",
    "",
    correct ? "回答正确！" : incorrectText(question, record, comparison),
  );
  if (explanation && question.referenceAnswer) {
    text.append(question.referenceAnswer);
  }
  if (comparison) {
    text.append(
      element("span", "answer-summary", choiceSummary(record.submitted, question.answer)),
    );
  }
  if (finished) {
    text.append(element("span", "answer-complete", "本组练习已完成"));
  }
  banner.append(createIcon(correct ? "check" : "close", { size: "sm" }), text);
  const reference = element("div", "answer-reference");
  if (explanation) {
    reference.append(createIcon("info", { size: "xs" }));
  }
  const content = element("div");
  content.append(
    element("h4", "", explanation ? "解析" : "参考答案"),
    element("p", "", explanation || referenceText(question)),
  );
  if (comparison && question.explanation) {
    content.append(element("h4", "", "解析"), element("p", "", question.explanation));
  }
  reference.append(content);
  feedback.append(banner, reference);
  return feedback;
}

// 同一道题始终保留题头与跳题菜单。填空题在提交和重答时重建输入框以应用逐空锁定。
const questionByCard = new WeakMap();

function resetAnswer({ card, record, isWritten, isSubmitted }) {
  card.oninput = null;
  card.onsubmit = null;
  if (isWritten) {
    syncComparisonLabel(card, isSubmitted && record.result === "pending_eval");
  }
  const replaceable = ":scope > :not(.question-meta-bar, .question-prompt, .choice-set)";
  for (const item of card.querySelectorAll(replaceable)) {
    item.remove();
  }
}

function answerState(material, question) {
  const record = material.answers[question.number] || {
    submitted: null,
    draft: null,
    result: null,
    retrying: false,
    blankResults: null,
    lockedBlanks: null,
    history: [],
  };
  const isSubmitted = record.submitted !== null && !record.retrying;
  const isWritten = question.type === "short_answer" || question.type === "essay";
  return { record, isSubmitted, isWritten };
}

export function buildQuestionCard({
  previous,
  material,
  question,
  candidate,
  activePool,
  nextQuestion,
  finished,
  independent,
  jump,
  locate,
}) {
  const { record, isSubmitted, isWritten } = answerState(material, question);
  const reuse = questionByCard.get(previous) === question;
  const card = reuse ? previous : element("form", "question-card");
  if (reuse && !candidate) {
    card.querySelector("[data-practice-position]")?.remove();
  }
  const result = record.result ?? "";
  const sameStage = reuse && card.dataset.reviewing === String(isSubmitted);
  if (sameStage && card.dataset.result === result) {
    return card;
  }
  const context = {
    card,
    material,
    question,
    candidate,
    record,
    isSubmitted,
    isWritten,
    activePool,
    advance: advanceStep(material, question.number, nextQuestion),
    finished,
    independent,
    jump,
    locate,
  };
  card.dataset.result = result;
  if (sameStage && isWritten && isSubmitted) {
    updateAssessment(context);
    return card;
  }
  card.dataset.reviewing = String(isSubmitted);
  if (reuse) {
    resetAnswer(context);
  } else {
    questionByCard.set(card, question);
    card.setAttribute("aria-labelledby", "practice-prompt");
    card.dataset.number = String(question.number);
    card.dataset.type = question.type;
    addQuestionHeading(context);
  }
  // 题头在重答时复用，随作答阶段更新提示词入口。主观题讲解位于自评对照区。
  const metaBar = card.querySelector(".question-meta-bar");
  metaBar.querySelector(".question-meta-bar__right")?.remove();
  if (isWritten && isSubmitted) {
    appendSelfEvaluation(context);
  } else {
    const actions = element("div", "question-meta-bar__right");
    actions.append(answerPromptButton(material, question, isSubmitted ? "review" : "practice"));
    metaBar.append(actions);
    appendAnswer(context);
  }
  return card;
}

function appendAnswer(details) {
  const { card, record, isSubmitted, locate } = details;
  const validationErr = element("p", "field__error");
  validationErr.id = "practice-answer-error";
  validationErr.setAttribute("role", "alert");
  const context = { ...details, validationErr };
  const handleSubmit = () => submitAnswer(context, getCurrentValue());
  const getCurrentValue = answerFields(context, handleSubmit);
  card.append(validationErr);
  const actions = document.createElement("div");
  actions.className = "question-actions";

  if (isSubmitted) {
    const result = element("div", "answer-result");
    result.append(showFeedback(context), actions);
    card.append(result);
    appendRetry(actions, context);
    appendReadButton(actions, record, locate);
  } else {
    appendSubmit(actions, context, getCurrentValue, handleSubmit);
    appendReadButton(actions, record, locate);
    card.append(actions);
  }
}
