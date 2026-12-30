import { createIcon } from "./icons.js";
import { createButton } from "./ui/button.js";

let nextId = 0;

function button(className, role) {
  const node = createButton({ unstyled: true, className });
  node.setAttribute("role", role);
  return node;
}

function placeMenu(trigger, menu, viewport) {
  const anchor = trigger.getBoundingClientRect();
  const css = getComputedStyle(trigger);
  const gap = Number.parseFloat(css.getPropertyValue("--space-1"));
  const inset = Number.parseFloat(css.getPropertyValue("--space-2"));
  const screen = document.querySelector("[data-framed] .app-shell")?.getBoundingClientRect();
  const left = (screen?.left ?? 0) + inset;
  const right = (screen?.right ?? window.innerWidth) - inset;
  const below = (screen?.bottom ?? window.innerHeight) - anchor.bottom - inset - gap;
  const above = anchor.top - (screen?.top ?? 0) - inset - gap;
  menu.style.setProperty("--_available", `${right - left}px`);
  menu.style.setProperty("--_width", `${Math.min(anchor.width, right - left)}px`);
  const width = menu.getBoundingClientRect().width;
  const up = viewport.scrollHeight > below && above > below;
  const x = Math.max(left, Math.min(anchor.left, right - width));
  menu.style.setProperty("--_limit", `${Math.max(0, up ? above : below)}px`);
  viewport.toggleAttribute("data-scrollable", viewport.scrollHeight > viewport.clientHeight);
  menu.style.setProperty("--_x", `${Math.round(x)}px`);
  menu.style.setProperty(
    "--_y",
    `${Math.round(up ? anchor.top - gap - menu.offsetHeight : anchor.bottom + gap)}px`,
  );
}

function visibleChoices(field) {
  return [...field.options].filter(
    (option) => !option.selected && !option.hidden && !option.closest("optgroup[hidden]"),
  );
}

// 鼠标从触发器拖到选项上松开也能选择。触屏滑动时只接受真正的点击。
export function choiceButton(option, choose) {
  const item = button("pl-select__option", "option");
  item.setAttribute("aria-selected", String(option.selected));
  item.tabIndex = -1;
  item.disabled = option.matches(":disabled");
  item.addEventListener("pointerup", (event) => {
    if (event.pointerType === "mouse" && event.button === 0 && !event.defaultPrevented) {
      choose(option);
    }
  });
  item.addEventListener("click", (event) => {
    if (event.pointerType !== "mouse") {
      choose(option);
    }
  });
  return item;
}

function renderChoices(field, menu, choose) {
  const viewport = menu.firstElementChild;
  const items = [];
  let previous = null;
  viewport.replaceChildren();
  for (const option of visibleChoices(field)) {
    const group = option.closest("optgroup");
    if (group && previous !== group) {
      const heading = document.createElement("span");
      heading.className = "pl-select__label";
      heading.textContent = group.label;
      viewport.append(heading);
    }
    previous = group;
    const item = choiceButton(option, choose);
    item.textContent = option.label;
    viewport.append(item);
    if (item.disabled) {
      continue;
    }
    items.push(item);
    item.addEventListener("pointermove", (event) => {
      if (event.pointerType === "mouse") {
        item.focus({ preventScroll: true });
      }
    });
    item.addEventListener("pointerleave", () => {
      if (item === document.activeElement) {
        menu.focus({ preventScroll: true });
      }
    });
  }
  if (!viewport.childElementCount) {
    viewport.textContent = "暂无其他选项";
  }
  return items;
}

function focusChoice(item) {
  item.focus({ preventScroll: true });
  item.scrollIntoView({ block: "nearest" });
}

export function nextChoice(key, items, current) {
  const index = items.indexOf(current);
  const positions = {
    ArrowDown: Math.min(index + 1, items.length - 1),
    ArrowUp: index < 0 ? items.length - 1 : Math.max(0, index - 1),
    Home: 0,
    End: items.length - 1,
  };
  return items[positions[key]];
}

function moveFocus(key, items) {
  const item = nextChoice(key, items, document.activeElement);
  if (!item) {
    return false;
  }
  focusChoice(item);
  return true;
}

// 连续输入匹配前缀，重复同一个字则在同首字选项间循环。空格也可以是名称的一部分。
function createTypeahead() {
  let prefix = "";
  let last = 0;
  return (event, choices) => {
    if (event.timeStamp - last > 1000) {
      prefix = "";
    }
    if (event.ctrlKey || event.altKey || event.metaKey || event.key.length !== 1) {
      return;
    }
    if (event.key === " " && !prefix) {
      return;
    }
    event.preventDefault();
    last = event.timeStamp;
    prefix += event.key.toLowerCase();
    const repeated = [...prefix].every((letter) => letter === prefix[0]);
    const query = repeated ? prefix[0] : prefix;
    const current = choices.indexOf(document.activeElement);
    const start = Math.max(0, current);
    const ordered = [...choices.slice(start), ...choices.slice(0, start)];
    return ordered.find((item) => {
      const label = item.label ?? item.textContent;
      return (
        (item !== document.activeElement || !repeated) && label.toLowerCase().startsWith(query)
      );
    });
  };
}

// 与正式版一致，按下后在 10px 内松开仅展开，拖到选项上松开才选择。
function watchRelease(menu, pointer, signal) {
  function release(event) {
    if (event.pointerId !== pointer.pointerId) {
      return;
    }
    window.removeEventListener("pointerup", release, true);
    window.removeEventListener("pointercancel", release, true);
    const moved = Math.max(
      Math.abs(event.clientX - pointer.clientX),
      Math.abs(event.clientY - pointer.clientY),
    );
    if (event.type === "pointercancel" || (moved > 10 && !menu.contains(event.target))) {
      menu.hidePopover();
    } else if (moved <= 10) {
      event.preventDefault();
    }
  }
  window.addEventListener("pointerup", release, { capture: true, signal });
  window.addEventListener("pointercancel", release, { capture: true, signal });
}

// 原生字段保留表单值与 change 事件。触发器和浮层仅负责展示以及键盘/指针操作。
export function enhanceSelect(field, { className = "", signal: lifetime, createList } = {}) {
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
  // 声明原生触发源，避免按下展开后同一个指针的松开被当成外部轻关闭。
  trigger.popoverTargetElement = menu;
  trigger.popoverTargetAction = "show";
  trigger.setAttribute("aria-controls", menu.id);
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-autocomplete", "none");
  trigger.setAttribute("aria-expanded", "false");
  field.before(wrapper);
  const wasHidden = field.hidden;
  field.hidden = true;
  wrapper.append(trigger, field, menu);
  const list = createList?.({ field, trigger, menu, viewport, choose });
  let items = [];
  let watching;
  let parentDialog;
  let search = createTypeahead();

  function sync() {
    const selected = field.selectedOptions[0];
    const label = selected?.label ?? "";
    if (value.textContent !== label) {
      value.replaceChildren(...(list && selected ? list.valueParts(selected) : [label]));
    }
    trigger.disabled = field.matches(':disabled, [aria-disabled="true"]');
    trigger.setAttribute("aria-required", String(field.required));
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
    if (menu.matches(":popover-open")) {
      menu.hidePopover();
    } else {
      // 脱离文档时浏览器直接移出顶层，不一定触发 beforetoggle。
      watching?.abort();
      trigger.setAttribute("aria-expanded", "false");
      restoreDialog();
    }
  }

  function selectOption(option) {
    if (trigger.disabled || option.matches(":disabled")) {
      return;
    }
    field.selectedIndex = option.index;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function choose(option) {
    if (menu.matches(":popover-open")) {
      close();
      if (!option.selected) {
        selectOption(option);
      }
    }
  }

  function open(pointer) {
    if (trigger.disabled || menu.matches(":popover-open")) {
      return;
    }
    search = createTypeahead();
    if (!list) {
      // 调用方可能在挂载后才关联 label。直接引用组合框会读出选中值。
      menu.ariaLabel = trigger.ariaLabel;
      menu.ariaLabelledByElements =
        trigger.ariaLabelledByElements ?? (trigger.ariaLabel ? null : [...trigger.labels]);
    }
    items = list ? list.render() : renderChoices(field, menu, choose);
    menu.showPopover();
    // 同一次轻关闭只由最上层菜单处理。等原生点击完成后再恢复外层弹窗。
    parentDialog ??= trigger.closest('dialog[closedby="any"]');
    if (parentDialog) {
      parentDialog.closedBy = "closerequest";
    }
    trigger.setAttribute("aria-expanded", "true");
    const place = () => placeMenu(trigger, menu, viewport);
    place();
    if (list) {
      list.focus();
    } else {
      (items[0] ?? menu).focus({ preventScroll: true });
    }
    watching = new AbortController();
    const { signal } = watching;
    const bounds = new ResizeObserver(() => {
      if (trigger.checkVisibility()) {
        place();
      } else {
        close();
      }
    });
    bounds.observe(trigger);
    signal.addEventListener("abort", () => bounds.disconnect(), { once: true });
    window.addEventListener("blur", close, { signal });
    window.addEventListener("pagehide", close, { signal });
    window.addEventListener("resize", close, { signal });
    window.addEventListener("scroll", place, { capture: true, signal });
    if (pointer) {
      watchRelease(menu, pointer, signal);
    }
  }

  function restoreDialog() {
    if (parentDialog && !menu.matches(":popover-open")) {
      parentDialog.closedBy = "any";
      parentDialog = null;
    }
  }

  function destroy() {
    if (menu.matches(":popover-open")) {
      close();
    }
    restoreDialog();
    watching?.abort();
    observer.disconnect();
    field.removeEventListener("input", sync);
    field.removeEventListener("change", sync);
    lifetime?.removeEventListener("abort", destroy);
    field.hidden = wasHidden;
    wrapper.replaceWith(field);
  }

  menu.addEventListener("beforetoggle", (event) => {
    if (event.newState === "closed") {
      search = createTypeahead();
      trigger.setAttribute("aria-expanded", "false");
      watching?.abort();
      if (trigger.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    }
  });
  menu.addEventListener("toggle", restoreDialog);
  trigger.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button === 0 && !event.ctrlKey) {
      event.preventDefault();
      open(event);
    }
  });
  trigger.addEventListener("click", (event) => {
    event.preventDefault();
    // 触屏随轻点展开，滑动列表时不抢手势。兼容无 pointerdown 的点击与辅助技术。
    if (event.pointerType !== "mouse" || !menu.matches(":popover-open")) {
      open();
    }
  });
  trigger.addEventListener("keydown", (event) => {
    if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) {
      return;
    }
    const match = search(
      event,
      visibleChoices(field).filter((option) => !option.matches(":disabled")),
    );
    if (match) {
      selectOption(match);
    } else if (
      !event.defaultPrevented &&
      ["ArrowUp", "ArrowDown", "Enter", " "].includes(event.key)
    ) {
      event.preventDefault();
      open();
    }
  });
  menu.addEventListener("keydown", (event) => {
    if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) {
      return;
    }
    // 先退出选择，再让页面接管查找和打开快捷键，避免归焦时打断新操作。
    if (
      (event.ctrlKey || event.metaKey) &&
      !event.altKey &&
      !event.shiftKey &&
      ["f", "o"].includes(event.key.toLowerCase())
    ) {
      close();
      return;
    }
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (list?.handleKey(event)) {
      return;
    } else if (event.key === "Tab") {
      // 收起时先还焦到触发器，由浏览器继续正向或反向移焦。
      close();
    } else if (moveFocus(event.key, items)) {
      event.preventDefault();
    } else {
      const match = search(event, items);
      if (match) {
        focusChoice(match);
      }
    }
  });
  const observer = new MutationObserver(sync);
  observer.observe(field, { subtree: true, childList: true, attributes: true });
  field.addEventListener("input", sync);
  field.addEventListener("change", sync);
  lifetime?.addEventListener("abort", destroy, { once: true });
  sync();
  return { trigger, wrapper, sync, destroy };
}
