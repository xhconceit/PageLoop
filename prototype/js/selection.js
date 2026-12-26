import { createIcon } from "./icons.js";

let nextId = 0;

function button(className, role) {
  const node = document.createElement("button");
  node.type = "button";
  node.className = className;
  node.setAttribute("role", role);
  return node;
}

function placeMenu(trigger, menu) {
  const { left, width, bottom, top } = trigger.getBoundingClientRect();
  const css = getComputedStyle(trigger);
  const gap = Number.parseFloat(css.getPropertyValue("--space-1"));
  const inset = Number.parseFloat(css.getPropertyValue("--space-2"));
  const below = window.innerHeight - bottom - inset - gap;
  const above = top - inset - gap;
  const viewport = menu.firstElementChild;
  menu.style.setProperty("--_width", `${width}px`);
  const up = viewport.scrollHeight > below && above > below;
  const x = Math.max(inset, Math.min(left, window.innerWidth - width - inset));
  menu.style.setProperty("--_limit", `${Math.max(0, up ? above : below)}px`);
  viewport.toggleAttribute("data-scrollable", viewport.scrollHeight > viewport.clientHeight);
  menu.style.setProperty("--_x", `${Math.round(x)}px`);
  menu.style.setProperty(
    "--_y",
    `${Math.round(up ? top - gap - menu.offsetHeight : bottom + gap)}px`,
  );
}

function renderChoices(field, menu, choose) {
  const items = [];
  let previous = null;
  menu.replaceChildren();
  for (const option of field.options) {
    if (
      option.selected ||
      option.hidden ||
      (option.parentElement.hidden && option.parentElement !== field)
    ) {
      continue;
    }
    const group = option.closest("optgroup");
    if (group && previous !== group) {
      const heading = document.createElement("span");
      heading.className = "pl-select__label";
      heading.textContent = group.label;
      menu.append(heading);
    }
    previous = group;
    const item = button("pl-select__option", "option");
    item.setAttribute("aria-selected", "false");
    item.tabIndex = -1;
    item.textContent = option.label;
    item.disabled = option.matches(":disabled");
    item.addEventListener("pointermove", () => item.focus({ preventScroll: true }));
    item.addEventListener("click", () => choose(option));
    menu.append(item);
    if (!item.disabled) {
      items.push(item);
    }
  }
  if (!menu.childElementCount) {
    menu.textContent = "暂无其他选项";
  }
  return items;
}

function moveFocus(key, items) {
  const index = items.indexOf(document.activeElement);
  const positions = {
    ArrowDown: Math.min(index + 1, items.length - 1),
    ArrowUp: Math.max(0, index - 1),
    Home: 0,
    End: items.length - 1,
  };
  const item = items[positions[key]];
  if (!item) {
    return false;
  }
  item.focus({ preventScroll: true });
  item.scrollIntoView({ block: "nearest" });
  return true;
}

// 原生字段保留表单值与 change 事件。触发器和浮层仅负责展示以及键盘/指针操作。
export function enhanceSelect(field, { className = "", signal } = {}) {
  const wrapper = document.createElement("span");
  wrapper.className = "pl-select";
  const trigger = button(`pl-select__trigger ${className}`.trim(), "combobox");
  const value = document.createElement("span");
  value.className = "pl-select__value";
  trigger.append(value, createIcon("chevron-down", { tone: "muted" }));
  const menu = document.createElement("div");
  menu.id = `pl-options-${++nextId}`;
  menu.popover = "auto";
  menu.tabIndex = -1;
  menu.className = "pl-select__menu";
  const viewport = document.createElement("div");
  viewport.className = "pl-select__viewport";
  menu.append(viewport);
  menu.setAttribute("role", "listbox");
  trigger.setAttribute("aria-controls", menu.id);
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");
  field.before(wrapper);
  const wasHidden = field.hidden;
  field.hidden = true;
  wrapper.append(trigger, field, menu);
  let items = [];
  let watching;

  function sync() {
    const label = field.selectedOptions[0]?.label ?? "";
    if (value.textContent !== label) {
      value.textContent = label;
    }
    trigger.disabled = field.disabled;
    trigger.title = field.title;
    for (const name of [
      "aria-label",
      "aria-labelledby",
      "aria-describedby",
      "aria-invalid",
      "aria-disabled",
    ]) {
      if (field.hasAttribute(name)) {
        trigger.setAttribute(name, field.getAttribute(name));
      } else {
        trigger.removeAttribute(name);
      }
    }
    if (menu.matches(":popover-open")) {
      menu.hidePopover();
    }
  }

  function close() {
    menu.hidePopover();
    if (trigger.isConnected) {
      trigger.focus({ preventScroll: true });
    }
  }
  function choose(option) {
    close();
    field.selectedIndex = option.index;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function open() {
    if (trigger.matches(":disabled, [aria-disabled=true]")) {
      return;
    }
    if (menu.matches(":popover-open")) {
      close();
      return;
    }
    items = renderChoices(field, viewport, choose);
    menu.showPopover();
    trigger.setAttribute("aria-expanded", "true");
    const place = () => placeMenu(trigger, menu);
    place();
    (items[0] ?? menu).focus({ preventScroll: true });
    watching = new AbortController();
    window.addEventListener("resize", place, { signal: watching.signal });
    window.addEventListener("scroll", place, { capture: true, signal: watching.signal });
  }
  function destroy() {
    watching?.abort();
    observer.disconnect();
    field.removeEventListener("input", sync);
    field.removeEventListener("change", sync);
    signal?.removeEventListener("abort", destroy);
    field.hidden = wasHidden;
    wrapper.replaceWith(field);
  }

  menu.addEventListener("beforetoggle", (event) => {
    if (event.newState === "closed") {
      trigger.setAttribute("aria-expanded", "false");
      watching?.abort();
    }
  });
  trigger.addEventListener("click", open);
  trigger.addEventListener("keydown", (event) => {
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      open();
    }
  });
  menu.addEventListener("keydown", (event) => {
    if (event.isComposing || event.keyCode === 229) {
      return;
    }
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "Tab" || moveFocus(event.key, items)) {
      event.preventDefault();
    }
  });
  const observer = new MutationObserver(sync);
  observer.observe(field, { subtree: true, childList: true, attributes: true });
  field.addEventListener("input", sync);
  field.addEventListener("change", sync);
  signal?.addEventListener("abort", destroy, { once: true });
  sync();
  return { trigger, wrapper, sync, destroy };
}
