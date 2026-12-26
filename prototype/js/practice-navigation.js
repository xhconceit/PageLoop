import { enhanceSelect } from "./selection.js";

// 同名教材小节不能唯一定位时保留题库的章节。PDF 页码和页内标题可指向同一页。
export function groupQuestions({ format, sections, questions }) {
  const positions = new Map();
  function register(title, index) {
    if (positions.has(title) && positions.get(title) !== index) {
      positions.set(title, null);
    } else {
      positions.set(title, index);
    }
  }
  sections.forEach((section, index) => {
    register(section.title, index);
    if (format === "PDF") {
      register(`第 ${index + 1} 页`, index);
      for (const line of section.paragraphs) {
        if (/^\d+(?:\.\d+)+\s+/.test(line)) {
          register(line.trim(), index);
        }
      }
    }
  });
  const groups = new Map();
  const byNumber = new Map();

  for (const question of questions) {
    const index = positions.get(question.section) ?? null;
    const key = index ?? question.section;
    if (!groups.has(key)) {
      const group = {
        index,
        title: sections[index]?.title ?? question.section,
        first: question.number,
        questions: [],
      };
      groups.set(key, group);
    }
    const group = groups.get(key);
    group.questions.push(question);
    byNumber.set(question.number, group);
  }
  const ordered = [...groups.values()].sort(
    (a, b) => (a.index ?? sections.length) - (b.index ?? sections.length),
  );
  function current(index, independent) {
    return independent ?? ordered.find((group) => group.index === index);
  }
  function adjacent(index, independent) {
    if (independent) {
      const i = ordered.indexOf(independent);
      return { previous: ordered[i - 1], next: ordered[i + 1] };
    }
    return {
      previous: ordered.findLast((item) => item.index !== null && item.index < index),
      next: ordered.find((item) => item.index === null || item.index > index),
    };
  }
  return { ordered, byNumber, current, adjacent, positions };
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
  status.tabIndex = -1;
  status.setAttribute("role", "status");
  status.setAttribute("aria-atomic", "true");
  element.append(status);
  function update(index, count, prefix = "", suffix = "") {
    const format = (value) => `${prefix}${value} / ${count}${suffix}`;
    element.dataset.extent = format(count);
    const text = format(index);
    if (status.textContent !== text) {
      status.textContent = text;
    }
  }
  return { element, status, update };
}

// 只替换题卡，章节选择与上一题/下一题按钮始终留在键盘焦点链上。
export function createPracticeNavigation(createIcon, choose, move) {
  const element = document.createElement("div");
  element.className = "practice-nav";
  element.hidden = true;
  const select = document.createElement("select");
  select.className = "select practice-section-select";
  const picker = document.createElement("span");
  picker.className = "practice-group-picker";
  picker.append(select);
  const control = enhanceSelect(select, { className: "practice-picker" });
  select.addEventListener("change", () => {
    if (select.value) {
      choose(Number(select.value));
    }
  });
  const title = document.createElement("span");
  title.className = "practice-section-title";
  const pager = document.createElement("nav");
  pager.className = "pager";
  const readout = createPagerReadout();
  const previous = pagerButton("上一题", createIcon("chevron-left", { size: "xs" }));
  const next = pagerButton("下一题", createIcon("chevron-right", { size: "xs" }));
  previous.addEventListener("click", () => move(-1));
  next.addEventListener("click", () => move(1));
  pager.append(previous, readout.element, next);
  element.append(picker, title, pager);

  let lastGroups;
  const empty = new Option("", "");
  function update(groups, active, section, index, unit) {
    element.hidden = false;
    title.hidden = !active || groups.length !== 1;
    title.textContent = active?.title ?? section.title;
    title.title = title.textContent;
    picker.hidden = !title.hidden;
    select.title = title.textContent;
    select.setAttribute("aria-label", unit === "页" ? "选择页码" : "选择章节");
    if (lastGroups !== groups) {
      select.replaceChildren(
        ...groups.map(
          (item) =>
            new Option(
              item.index === null ? `题库 · ${item.title}` : item.title,
              String(item.first),
            ),
        ),
      );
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
    pager.hidden = !active;
    if (!active) {
      return;
    }
    const count = active.questions.length;
    pager.setAttribute("aria-label", `本${unit}题目`);
    readout.update(index + 1, count, `本${unit} `);
    const focused = document.activeElement;
    previous.disabled = index <= 0;
    next.disabled = index >= count - 1;
    if ((focused === previous || focused === next) && focused.disabled) {
      readout.status.focus({ preventScroll: true });
    }
  }
  return { element, update };
}
