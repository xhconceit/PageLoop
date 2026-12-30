import { createIcon } from "../icons.js";
import { createButton } from "./button.js";

export function createExpander({
  collapsed = null,
  controls = {},
  label = "分栏显隐控件",
  className = "",
  disabled = false,
  onCollapsedChange,
} = {}) {
  const group = document.createElement("div");
  group.className = `expander ${className}`.trim();
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", label);

  function render() {
    group.dataset.collapsed = collapsed ?? "";
    for (const button of group.children) {
      const side = button.dataset.dir;
      button.hidden = collapsed === side;
      button.title = (side === "left" ? "向左" : "向右") + (collapsed ? "恢复双栏" : "收起");
      button.setAttribute("aria-label", button.title);
      button.setAttribute("aria-expanded", String(!collapsed));
      const target = controls[collapsed ?? side];
      if (target) {
        button.setAttribute("aria-controls", target);
      } else {
        button.removeAttribute("aria-controls");
      }
    }
  }

  for (const side of ["left", "right"]) {
    const button = createButton(
      { unstyled: true, className: "expander__btn", disabled },
      createIcon(`chevron-${side}`, { size: "sm" }),
    );
    button.dataset.dir = side;
    button.addEventListener("click", () => {
      if (group.ariaDisabled === "true") {
        return;
      }
      collapsed = collapsed ? null : side;
      render();
      if (button.hidden) {
        group.querySelector("button:not([hidden])").focus({ preventScroll: true });
      }
      onCollapsedChange?.(collapsed);
    });
    group.append(button);
  }
  render();
  return group;
}

let tabSequence = 0;

// 轨道共用选中状态与键盘导航。只有标签页关联内容面板。
function createGroup(options, tabs) {
  const {
    items,
    label,
    value,
    defaultValue,
    onValueChange,
    orientation = "horizontal",
    activationMode = "automatic",
    dir = "ltr",
    loop = true,
    variant = "solid",
    shape = "pill",
    size = "md",
    className = "",
    disabled = false,
  } = options;
  const list = document.createElement("div");
  list.className = "segments";
  list.setAttribute("role", tabs ? "tablist" : "group");
  list.setAttribute("aria-label", label);
  if (disabled) {
    list.setAttribute("aria-disabled", "true");
  }
  list.dir = dir;
  Object.assign(list.dataset, { orientation, variant, shape, size });
  const root = tabs ? document.createElement("div") : list;
  if (tabs) {
    list.setAttribute("aria-orientation", orientation);
    root.className = "segments-group";
    root.append(list);
  }
  if (className) {
    root.className += ` ${className}`;
  }

  const id = tabs ? `tabs-${++tabSequence}` : "";
  const buttons = items.map((item, index) => {
    const button = createButton(
      { unstyled: true, className: "segments__item", disabled: disabled || item.disabled },
      item.label,
    );
    button.value = item.value;
    list.append(button);
    if (tabs) {
      const panel = item.panel instanceof HTMLElement ? item.panel : document.createElement("div");
      if (panel !== item.panel) {
        panel.append(item.panel ?? "");
      }
      panel.classList.add("segments-group__panel");
      panel.id ||= `${id}-panel-${index}`;
      const control = panel.querySelector("a[href], :enabled, [tabindex]");
      if (!panel.hasAttribute("tabindex") && !control) {
        panel.tabIndex = 0;
      }
      panel.setAttribute("role", "tabpanel");
      button.id = `${id}-tab-${index}`;
      button.setAttribute("role", "tab");
      button.setAttribute("aria-controls", panel.id);
      panel.setAttribute("aria-labelledby", button.id);
      root.append(panel);
    }
    button.addEventListener("click", () => select(button));
    button.addEventListener("keydown", (event) => navigate(event, button));
    return button;
  });

  function select(button) {
    const selected = tabs ? button.ariaSelected : button.ariaPressed;
    if (button.closest('[aria-disabled="true"]') || selected === "true") {
      return;
    }
    renderSelection(list, button);
    onValueChange?.(button.value);
  }

  function navigate(event, button) {
    if (
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      button.closest('[aria-disabled="true"]')
    ) {
      return;
    }
    const available = buttons.filter((item) => !item.disabled && item.ariaDisabled !== "true");
    const index = available.indexOf(button);
    const vertical = orientation === "vertical";
    const previous = vertical ? "ArrowUp" : dir === "rtl" ? "ArrowRight" : "ArrowLeft";
    const next = vertical ? "ArrowDown" : dir === "rtl" ? "ArrowLeft" : "ArrowRight";
    const target = {
      Home: 0,
      End: available.length - 1,
      [previous]: index - 1,
      [next]: index + 1,
    }[event.key];
    if (target === undefined) {
      return;
    }
    event.preventDefault();
    const destination = available[loop ? (target + available.length) % available.length : target];
    if (destination) {
      if (activationMode === "automatic") {
        select(destination);
      } else {
        button.tabIndex = -1;
        destination.tabIndex = 0;
      }
      destination.focus();
    }
  }

  const initial = buttons.find(
    (button) => button.value === (value ?? defaultValue) && (disabled || !button.disabled),
  );
  renderSelection(list, initial ?? (tabs ? buttons.find((button) => !button.disabled) : null));
  return root;
}

function renderSelection(list, selected) {
  const tabs = list.getAttribute("role") === "tablist";
  const entry = selected ?? list.querySelector("button:enabled");
  let panel = list.nextElementSibling;
  for (const button of list.children) {
    button.setAttribute(tabs ? "aria-selected" : "aria-pressed", String(button === selected));
    button.tabIndex = button === entry ? 0 : -1;
    if (tabs) {
      panel.hidden = button !== selected;
      panel = panel.nextElementSibling;
    }
  }
}

// 由调用方重设当前标签，不触发用户选择回调。
export function setTabsValue(root, value) {
  const list = root.firstElementChild;
  const button = [...list.children].find((item) => item.value === value);
  if (button) {
    renderSelection(list, button);
  }
}

export function createSegments(options) {
  return createGroup(options, false);
}

export function createTabs(options) {
  return createGroup(options, true);
}
