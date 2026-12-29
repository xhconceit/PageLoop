import { createIcon } from "./icons.js";
import { attachImeEnterGuard } from "./ime.js";
import { choiceButton, nextChoice } from "./selection.js";

const SEPARATOR = " · ";
const SEARCH_THRESHOLD = 8;

function pageTitle(title, index, bookUnit) {
  if (index === null || bookUnit !== "页") {
    return title;
  }
  const page = `第 ${index + 1} 页`;
  return title.startsWith(page) ? title : `${page} · ${title}`;
}

// 只在相邻独立章节确实共享完整路径时折叠前缀。切换顺序与底栏一致，仍按组首题号定位。
export function practiceOptions(groups, bookUnit) {
  const fragment = document.createDocumentFragment();
  const parents = groups.map(({ index, title }) => {
    const split = title.lastIndexOf(SEPARATOR);
    return index === null && split > 0 ? title.slice(0, split) : "";
  });
  let section;
  groups.forEach(({ index, title, first, questions }, i) => {
    const parent = parents[i];
    const shared = parent && (parents[i - 1] === parent || parents[i + 1] === parent);
    const source = index === null ? "题库" : "教材";
    const heading = shared ? source + SEPARATOR + parent : source;
    if (section?.label !== heading) {
      section = document.createElement("optgroup");
      section.label = heading;
      fragment.append(section);
    }
    const full = pageTitle(title, index, bookUnit);
    const name = shared ? title.slice(parent.length + SEPARATOR.length) : full;
    const option = new Option(name, String(first));
    option.label = index === null ? `题库 · ${title}` : full;
    option.dataset.count = String(questions.length);
    section.append(option);
  });
  return fragment;
}

// 空间不足时先缩短路径，让区分章节的末段留在入口上。
function valueParts(option) {
  const split = option.label.lastIndexOf(SEPARATOR);
  if (split < 0) {
    return [option.label];
  }
  return [
    option.label.slice(0, split),
    SEPARATOR,
    option.label.slice(split + SEPARATOR.length),
  ].map((text) => Object.assign(document.createElement("span"), { textContent: text }));
}

function normalize(text) {
  return text.normalize("NFKC").toLowerCase();
}

export function createPracticeList({ field, trigger, menu, viewport, choose }) {
  menu.classList.add("practice-list");
  menu.setAttribute("role", "dialog");
  trigger.setAttribute("aria-haspopup", "dialog");
  viewport.id = `${menu.id}-list`;
  viewport.setAttribute("role", "listbox");

  const search = document.createElement("label");
  search.className = "practice-list__search";
  const input = document.createElement("input");
  input.type = "search";
  input.autocomplete = "off";
  input.className = "catalog-search";
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", viewport.id);
  input.setAttribute("aria-expanded", "true");
  const count = document.createElement("span");
  count.setAttribute("role", "status");
  count.setAttribute("aria-live", "polite");
  search.append(createIcon("search"), input, count);
  const empty = document.createElement("p");
  empty.className = "practice-list__empty";
  menu.prepend(search);
  menu.append(empty);

  let rows;
  const matches = [];
  let current;
  let cursor;

  function render() {
    const label = field.getAttribute("aria-label");
    menu.setAttribute("aria-label", label);
    viewport.setAttribute("aria-label", label);
    const target = label === "选择页码" ? "章节或页码" : "章节";
    input.placeholder = `搜索${target}`;
    input.setAttribute("aria-label", input.placeholder);
    empty.textContent = `未找到匹配的${target}`;
    input.value = "";
    rows = [];
    current = null;
    const sections = field.querySelectorAll("optgroup");
    const fragment = document.createDocumentFragment();
    for (const section of sections) {
      const group = document.createElement("div");
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", section.label);
      if (sections.length > 1 || section.label !== "教材") {
        const heading = document.createElement("div");
        heading.className = "practice-list__heading";
        heading.textContent = section.label;
        heading.title = section.label;
        group.append(heading);
      }
      for (const option of section.children) {
        const item = choiceButton(option, choose);
        item.id = `${viewport.id}-${option.value}`;
        item.title = option.label;
        item.setAttribute("aria-label", option.label);
        const text = document.createElement("span");
        text.textContent = option.text;
        const size = document.createElement("span");
        size.className = "practice-list__size";
        size.textContent = `${option.dataset.count} 题`;
        item.setAttribute("aria-description", size.textContent);
        item.append(text);
        if (option.selected) {
          current = item;
          item.append(createIcon("check"));
        }
        item.append(size);
        group.append(item);
        rows.push({ item, key: normalize(option.label).replace(/\s+/g, "") });
      }
      fragment.append(group);
    }
    viewport.replaceChildren(fragment);
    search.hidden = rows.length < SEARCH_THRESHOLD;
    updateMatches();
    return matches;
  }

  // 输入时让焦点留在搜索框，方向键仅移动待确认的选项，不提前切换题卡。
  function highlight(item, block) {
    cursor?.removeAttribute("data-highlighted");
    cursor = item;
    if (!item) {
      input.removeAttribute("aria-activedescendant");
      return;
    }
    input.setAttribute("aria-activedescendant", item.id);
    item.toggleAttribute("data-highlighted", true);
    item.scrollIntoView({ block, container: "nearest" });
  }

  function updateMatches() {
    const query = normalize(input.value).trim();
    const words = query.split(/\s+/);
    matches.length = 0;
    for (const { item, key } of rows) {
      item.hidden = !words.every((word) => key.includes(word));
      if (!item.hidden) {
        matches.push(item);
      }
    }
    empty.hidden = matches.length > 0;
    viewport.hidden = !matches.length;
    count.textContent = query ? `${matches.length} / ${rows.length}` : `共 ${rows.length} 项`;
    if (search.hidden) {
      highlight(null);
      return;
    }
    const target = query ? matches[0] : (current ?? matches[0]);
    highlight(target, query ? "nearest" : "center");
  }

  input.addEventListener("input", updateMatches);
  attachImeEnterGuard(input, () => cursor?.click());

  function focus() {
    const item = current ?? matches[0];
    (search.hidden ? item : input).focus({ preventScroll: true });
    item.scrollIntoView({ block: "center", container: "nearest" });
  }

  function handleKey(event) {
    if (event.key === "Tab") {
      menu.hidePopover();
      return true;
    }
    if (event.target !== input) {
      return false;
    }
    if (input.value && (event.key === "Home" || event.key === "End")) {
      return true;
    }
    const next = nextChoice(event.key, matches, cursor);
    if (next) {
      event.preventDefault();
      highlight(next, "nearest");
    }
    return true;
  }

  return { render, focus, handleKey, valueParts };
}
