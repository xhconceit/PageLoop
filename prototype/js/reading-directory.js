import { attachImeEnterGuard } from "./ime.js";
import { createIcon } from "./icons.js";

const PAGE_COLUMNS = 5;

function tool(label) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn--tool btn--sm";
  button.textContent = label;
  return button;
}

function pageJump(choose, locate) {
  const form = document.createElement("form");
  form.className = "toc-jump";
  const current = tool("当前页");
  current.prepend(createIcon("book-open", { size: "xs" }));
  current.title = "定位到当前页";
  current.addEventListener("click", locate);
  const input = document.createElement("input");
  input.className = "input";
  input.type = "text";
  input.inputMode = "numeric";
  input.enterKeyHint = "go";
  input.autocomplete = "off";
  input.placeholder = "输入页码";
  input.setAttribute("aria-label", "跳转页码");
  const submit = tool("跳转");
  submit.type = "submit";
  submit.className = "btn btn--secondary btn--sm";
  const hint = document.createElement("span");
  hint.id = "toc-page-error";
  hint.className = "field__error";
  hint.setAttribute("role", "alert");
  form.append(current, hint, input, submit);

  let total = 0;
  function pageNumber() {
    const raw = input.value.normalize("NFKC").trim();
    const number = Number(raw);
    return /^\d+$/.test(raw) && number >= 1 && number <= total ? number : null;
  }

  function validate(showError) {
    const number = pageNumber();
    const invalid = showError && number === null;
    current.hidden = invalid;
    hint.textContent = invalid ? `请输入 1–${total} 页` : "";
    if (invalid) {
      input.setAttribute("aria-invalid", "true");
      input.setAttribute("aria-describedby", hint.id);
    } else {
      input.removeAttribute("aria-invalid");
      input.removeAttribute("aria-describedby");
    }
    submit.disabled = number === null;
    return number;
  }

  attachImeEnterGuard(input, () => form.requestSubmit());
  input.addEventListener("input", () => validate(input.ariaInvalid === "true"));
  input.addEventListener("blur", () => {
    validate(input.ariaInvalid === "true" || Boolean(input.value.trim()));
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const number = validate(true);
    if (number === null) {
      input.focus();
      input.select();
      return;
    }
    choose(number - 1);
  });
  return {
    form,
    reset(count) {
      total = count;
      input.value = "";
      validate(false);
    },
  };
}

// 自动生成的“第 N 页”不是章节名。示例资料还可能在真实标题前带页码。
function chapterTitle(title, index) {
  const prefix = /^第\s*(\d+)\s*页(?:\s*·\s*|$)/.exec(title);
  return prefix && Number(prefix[1]) === index + 1 ? title.slice(prefix[0].length).trim() : title;
}

function entry(title, index) {
  const item = document.createElement("button");
  item.type = "button";
  item.className = "toc-item";
  item.dataset.index = String(index);
  if (!title) {
    item.textContent = String(index + 1);
    item.setAttribute("aria-label", `第 ${index + 1} 页`);
    return item;
  }
  const label = document.createElement("span");
  label.className = "toc-item__title";
  label.textContent = title;
  const depth = title.split(/\s/, 1)[0].split(".").length - 2;
  label.dataset.depth = String(Math.min(4, Math.max(0, depth)));
  const number = document.createElement("span");
  number.className = "toc-item__num";
  number.setAttribute("aria-hidden", "true");
  number.textContent = String(index + 1);
  item.append(label, number);
  return item;
}

function moveFocus(event, buttons, pages) {
  const target = event.target.closest(".toc-item");
  if (!target || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) {
    return;
  }
  const at = buttons.indexOf(target);
  const stride = pages ? PAGE_COLUMNS : 1;
  const last = buttons.length - 1;
  const next = {
    ArrowLeft: at ? at - 1 : last,
    ArrowRight: at === last ? 0 : at + 1,
    ArrowUp: Math.max(0, at - stride),
    ArrowDown: Math.min(last, at + stride),
    Home: 0,
    End: last,
  }[event.key];
  if (Number.isInteger(next)) {
    event.preventDefault();
    const button = buttons[next];
    target.tabIndex = -1;
    button.tabIndex = 0;
    button.focus();
  }
}

// 教材页码和练习题序使用相同的数字网格与方向键步长。
export function createDirectoryList() {
  const list = document.createElement("ol");
  list.className = "toc-list";
  list.style.setProperty("--_columns", PAGE_COLUMNS);
  const buttons = [];
  list.addEventListener("keydown", (event) =>
    moveFocus(event, buttons, list.hasAttribute("data-pages")),
  );

  function showCurrent(focus) {
    const item = list.querySelector('[tabindex="0"]');
    if (!item) {
      return;
    }
    if (focus) {
      item.focus({ preventScroll: true });
    }
    item.scrollIntoView({ block: "center", inline: "nearest", container: "nearest" });
  }

  return { list, buttons, showCurrent };
}

export function createReadingDirectory(trigger, { onOpen, onChoose }) {
  const popover = document.createElement("nav");
  popover.id = "reader-toc-popover";
  popover.popover = "auto";
  popover.className = "popover-panel popover-panel--toc";
  trigger.setAttribute("popovertarget", popover.id);
  const heading = document.createElement("div");
  heading.className = "toc-header";
  const title = document.createElement("span");
  const tabs = document.createElement("div");
  tabs.className = "toc-views";
  const chapters = tool("章节");
  const numbers = tool("页码");
  tabs.append(chapters, numbers);
  const count = document.createElement("span");
  count.className = "toc-header__count";
  heading.append(title, tabs, count);
  const { list, buttons, showCurrent } = createDirectoryList();
  const jump = pageJump(choose, () => changeView(true, true));
  popover.append(heading, list, jump.form);

  let sections;
  let titles;
  let selected;
  let pages;

  function choose(index) {
    onChoose(index);
    popover.hidePopover();
    trigger.focus({ preventScroll: true });
  }

  function markCurrent() {
    const active = pages
      ? buttons[selected]
      : buttons.findLast((item) => Number(item.dataset.index) <= selected);
    list.querySelector("[aria-current]")?.removeAttribute("aria-current");
    active?.setAttribute("aria-current", "location");
    list.querySelector('[tabindex="0"]')?.setAttribute("tabindex", "-1");
    (active ?? buttons[0]).tabIndex = 0;
  }

  function render() {
    chapters.setAttribute("aria-pressed", String(!pages));
    numbers.setAttribute("aria-pressed", String(pages));
    list.toggleAttribute("data-pages", pages);
    const rows = document.createDocumentFragment();
    buttons.length = 0;
    titles.forEach((text, index) => {
      if (!pages && !text) {
        return;
      }
      const li = document.createElement("li");
      const button = entry(pages ? "" : text, index);
      button.tabIndex = -1;
      buttons.push(button);
      li.append(button);
      rows.append(li);
    });
    list.replaceChildren(rows);
  }

  function changeView(grid, focus = false) {
    if (grid !== pages || !list.childElementCount) {
      pages = grid;
      render();
    }
    markCurrent();
    showCurrent(focus);
  }

  chapters.addEventListener("click", () => changeView(false));
  numbers.addEventListener("click", () => changeView(true));
  list.addEventListener("click", (event) => {
    const button = event.target.closest(".toc-item");
    if (button) {
      choose(Number(button.dataset.index));
    }
  });
  // 提前标记当前页，避免重开时先闪过上一次的位置。
  popover.addEventListener("beforetoggle", (event) => {
    if (event.newState !== "open") {
      return;
    }
    onOpen();
    jump.reset(sections.length);
    if (!buttons.length) {
      render();
    }
    markCurrent();
    requestAnimationFrame(() => {
      if (popover.matches(":popover-open")) {
        showCurrent(true);
      }
    });
  });

  function sync(material) {
    selected = material.selectedSectionIndex;
    if (sections === material.sections) {
      return;
    }
    sections = material.sections;
    const pdf = material.format === "PDF";
    titles = sections.map((section, i) => (pdf ? chapterTitle(section.title, i) : section.title));
    tabs.hidden = !pdf || !titles.some(Boolean);
    title.hidden = !tabs.hidden;
    title.textContent = pdf ? "页码导航" : "章节目录";
    popover.setAttribute("aria-label", pdf ? "页码目录" : "小节目录");
    count.textContent = `共 ${sections.length} ${pdf ? "页" : "节"}`;
    jump.form.hidden = !pdf;
    pages = pdf && tabs.hidden;
    // 翻页只更新位置，长目录在首次打开时才生成。
    buttons.length = 0;
    list.replaceChildren();
  }

  return { popover, sync };
}
