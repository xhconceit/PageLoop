import { setFeedbackRole } from "./ui/feedback.js";
import { createPracticeList, practiceOptions } from "./practice-list.js";
import { createDirectoryList } from "./reading-directory.js";
import { enhanceSelect } from "./selection.js";

export { groupQuestions } from "./practice-progress.js";

export function finishedAnswer(record) {
  return record?.result === "correct" && !record.retrying;
}

export function sourceLabel(material, independent, index = material.selectedSectionIndex) {
  if (independent) {
    return "独立练习";
  }
  if (material.format === "PDF") {
    return `第 ${index + 1} 页`;
  }
  const line = material.sections[index]?.lineNumber;
  if (material.format === "TXT" && line) {
    return `第 ${line} 行`;
  }
  return `第 ${index + 1} 节`;
}

function pagerButton(label, icon) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn--tool btn--circle";
  button.setAttribute("aria-label", label);
  button.append(icon);
  return button;
}

// 预留末页读数的宽度，数字位数变化时两个翻页按钮留在原位。
export function createPagerReadout() {
  const element = document.createElement("span");
  element.className = "pager__status";
  const status = document.createElement("span");
  setFeedbackRole(status);
  status.setAttribute("aria-atomic", "true");
  element.append(status);
  function update(index, count, prefix = "", suffix = "", extentCount = count) {
    const format = (value, total = count) => `${prefix}${value} / ${total}${suffix}`;
    element.dataset.extent = format(extentCount, extentCount);
    const text = format(index);
    if (status.textContent !== text) {
      status.textContent = text;
    }
  }
  return { element, status, update };
}

function createQuestionPicker(createIcon, jump) {
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "btn btn--tool practice-jump";
  const extent = document.createElement("span");
  extent.className = "practice-jump__extent";
  extent.setAttribute("aria-hidden", "true");
  const extentText = document.createElement("span");
  extentText.className = "pager__status";
  extent.append(extentText, createIcon("chevron-down", { size: "xs" }));
  const label = document.createElement("span");
  label.className = "practice-jump__label";
  const statusWrap = document.createElement("span");
  statusWrap.className = "pager__status";
  const statusText = document.createElement("span");
  setFeedbackRole(statusText);
  statusText.setAttribute("aria-atomic", "true");
  statusWrap.append(statusText);
  const arrow = createIcon("chevron-down", { size: "xs" });
  label.append(statusWrap, arrow);
  trigger.append(extent, label);
  const panel = document.createElement("div");
  panel.className = "popover-panel popover-panel--toc practice-questions";
  panel.id = "practice-questions";
  panel.popover = "auto";
  panel.setAttribute("role", "group");
  trigger.setAttribute("popovertarget", panel.id);
  trigger.setAttribute("aria-controls", panel.id);
  trigger.setAttribute("aria-expanded", "false");

  const header = document.createElement("div");
  header.className = "toc-header";
  const title = document.createElement("span");
  const count = document.createElement("span");
  count.className = "toc-header__count";
  header.append(title, count);
  const { list, buttons, showCurrent } = createDirectoryList();
  list.dataset.pages = "";
  panel.append(header, list);
  let state;

  function render() {
    const { questions, selected, unit, answers } = state;
    const items = document.createDocumentFragment();
    buttons.length = 0;
    let mastered = 0;
    questions.forEach(({ number }, index) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "toc-item";
      // 题库中可能穿插其他章节。用组内顺序显示，始终用原题号跳转和核对作答。
      button.value = String(number);
      button.textContent = String(index + 1);
      button.setAttribute("aria-label", `本${unit}第 ${index + 1} 题`);
      button.tabIndex = index === selected ? 0 : -1;
      if (index === selected) {
        button.setAttribute("aria-current", "step");
      }
      const record = answers[number];
      const done = finishedAnswer(record);
      const wrong = record?.result === "wrong" && !record.retrying;
      if (done) {
        mastered++;
        button.dataset.status = "done";
        button.append(createIcon("check", { size: "xs" }));
      } else if (wrong) {
        button.dataset.status = "wrong";
        button.append(createIcon("close", { size: "xs" }));
      }
      button.title = `题库第 ${number} 题${done ? "，已掌握" : wrong ? "，有误" : ""}`;
      button.setAttribute("aria-description", button.title);
      buttons.push(button);
      item.append(button);
      items.append(item);
    });
    count.textContent = `已掌握 ${mastered} / ${questions.length}`;
    list.replaceChildren(items);
  }

  panel.addEventListener("beforetoggle", (event) => {
    const open = event.newState === "open";
    trigger.setAttribute("aria-expanded", String(open));
    if (open) {
      render();
      requestAnimationFrame(() => {
        if (panel.matches(":popover-open")) {
          showCurrent(true);
        }
      });
    }
  });
  list.addEventListener("click", (event) => {
    const button = event.target.closest(".toc-item");
    if (button) {
      panel.hidePopover();
      jump(Number(button.value));
    }
  });
  panel.addEventListener("keydown", (event) => {
    if (event.key === "Tab") {
      panel.hidePopover();
      trigger.focus({ preventScroll: true });
    }
  });

  function update(questions, selected, unit, answers, maxCount = questions.length) {
    if (panel.matches(":popover-open") && state.questions !== questions) {
      panel.hidePopover();
    }
    state = { questions, selected, unit, answers };
    const text = `本${unit} ${selected + 1} / ${questions.length}`;
    if (statusText.textContent !== text) {
      statusText.textContent = text;
    }
    const extentLabel = `本${unit} ${maxCount} / ${maxCount}`;
    if (extentText.textContent !== extentLabel) {
      extentText.textContent = extentLabel;
    }
    trigger.disabled = questions.length < 2;
    trigger.title = trigger.disabled ? "" : `跳转到本${unit}其他题目`;
    trigger.setAttribute("aria-label", text);
    title.textContent = `本${unit}选题`;
    panel.setAttribute("aria-label", title.textContent);
  }
  return { trigger, panel, update };
}

// 只替换题卡，章节选择与上一题/下一题按钮始终留在键盘焦点链上。
export function createPracticeNavigation(createIcon, choose, move, jump) {
  const element = document.createElement("div");
  element.className = "practice-nav";
  element.hidden = true;
  const select = document.createElement("select");
  select.className = "select practice-section-select";
  const picker = document.createElement("span");
  picker.className = "practice-group-picker";
  picker.append(select);
  const control = enhanceSelect(select, {
    className: "practice-picker",
    createList: createPracticeList,
  });
  select.addEventListener("change", () => {
    if (select.value) {
      choose(Number(select.value));
    }
  });
  const title = document.createElement("span");
  title.className = "practice-section-title";
  const pager = document.createElement("nav");
  pager.className = "pager";
  const questions = createQuestionPicker(createIcon, jump);
  const previous = pagerButton("上一题", createIcon("chevron-left"));
  const next = pagerButton("下一题", createIcon("chevron-right"));
  previous.addEventListener("click", () => move(-1));
  next.addEventListener("click", () => move(1));
  pager.append(previous, questions.trigger, questions.panel, next);
  element.append(picker, title, pager);

  let lastGroups;
  const empty = new Option("", "");
  function syncPicker(groups, active, section, bookUnit, unit) {
    title.hidden = !active || groups.length !== 1;
    title.textContent = active?.title ?? section.title;
    title.title = title.textContent;
    picker.hidden = !title.hidden;
    select.title = title.textContent;
    select.setAttribute("aria-label", unit === "页" ? "选择页码" : "选择章节");
    if (lastGroups !== groups) {
      select.replaceChildren(practiceOptions(groups, bookUnit));
      lastGroups = groups;
    }
    if (!active) {
      empty.textContent = section.title;
      select.prepend(empty);
    } else {
      empty.remove();
    }
    select.value = active ? String(active.first) : "";
    control.sync();
  }

  function update(groups, active, index, material) {
    const section = material.sections[material.selectedSectionIndex] ?? material.sections[0];
    const bookUnit = material.format === "PDF" ? "页" : "节";
    const unit = active?.index === null ? "节" : bookUnit;
    element.hidden = false;
    syncPicker(groups, active, section, bookUnit, unit);
    pager.hidden = !active;
    if (!active) {
      return;
    }
    const count = active.questions.length;
    const maxCount = Math.max(1, ...groups.map((group) => group.questions.length));
    pager.setAttribute("aria-label", `本${unit}题目`);
    questions.update(active.questions, index, unit, material.answers, maxCount);
    const focused = document.activeElement;
    previous.disabled = index <= 0;
    next.disabled = index >= count - 1;
    if ((focused === previous || focused === next) && focused.disabled) {
      questions.trigger.focus({ preventScroll: true });
    }
  }
  return { element, update };
}
