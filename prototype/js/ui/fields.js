import { createIcon } from "../icons.js";

// root 供页面排列，control 保留浏览器原生的值、焦点、表单提交与输入事件。
function field(tag, base, { id, label, name, className = "", disabled, required, title }) {
  const control = document.createElement(tag);
  if (base || className) {
    control.className = `${base} ${className}`.trim();
  }
  if (id) {
    control.id = id;
  }
  if (label) {
    control.setAttribute("aria-label", label);
  }
  if (name) {
    control.name = name;
  }
  if (title) {
    control.title = title;
  }
  control.disabled = Boolean(disabled);
  control.required = Boolean(required);
  return control;
}

function textField(tag, options) {
  const control = field(tag, tag, options);
  if (tag === "input") {
    control.type = options.type ?? "text";
  }
  control.readOnly = Boolean(options.readOnly);
  control.placeholder = options.placeholder ?? "";
  control.defaultValue = options.value ?? "";
  if (options.inputMode) {
    control.inputMode = options.inputMode;
  }
  if (options.autocomplete) {
    control.autocomplete = options.autocomplete;
  }
  return control;
}

export function createInput(options = {}) {
  const control = textField("input", options);
  if (control.type !== "search") {
    return { root: control, control };
  }
  const root = document.createElement("span");
  root.className = "input-search";
  root.append(createIcon("search", { size: "xs" }), control);
  return { root, control };
}

export function createTextarea(options = {}) {
  const control = textField("textarea", options);
  const { rows, minRows, maxRows } = options;
  if (rows) {
    control.rows = rows;
  }
  if (minRows != null || maxRows != null) {
    const min = Math.max(1, Math.floor(minRows ?? control.rows));
    control.dataset.minRows = String(min);
    if (maxRows != null) {
      control.dataset.maxRows = String(Math.max(min, Math.floor(maxRows)));
    }
  } else {
    control.dataset.sizing = "fixed";
  }
  return { root: control, control };
}

function choice(type, { label, checked, value, className, ...options }) {
  const root = document.createElement("label");
  root.className = className ? `check-field ${className}` : "check-field";
  const control = field("input", "", options);
  control.type = type;
  control.defaultChecked = Boolean(checked);
  if (value != null) {
    control.value = value;
  }
  root.append(control, label ?? "");
  return { root, control };
}

export function createCheckbox(options = {}) {
  const result = choice("checkbox", options);
  result.control.indeterminate = Boolean(options.indeterminate);
  return result;
}

export function createRadio(options = {}) {
  return choice("radio", options);
}

// 保留原生选项。每次宿主连接时调用 enhanceSelect(control, { signal }) 挂载下拉层。
export function createSelect({ options = [], value, ...props } = {}) {
  const control = field("select", "select", props);
  for (const item of options) {
    const selected = item.value === value;
    const option = new Option(item.label, item.value, selected, selected);
    option.disabled = Boolean(item.disabled);
    control.add(option);
  }
  return { root: control, control };
}

// 校验条件和文案由调用方决定。错误节点保留位置，只在出错时关联到输入框。
export function bindValidation(control, error, message, isInvalid = (value) => !value.trim()) {
  error.textContent = message;
  const check = () => {
    const invalid = isInvalid(control.value);
    control.setAttribute("aria-invalid", String(invalid));
    error.setAttribute("aria-hidden", String(!invalid));
    if (invalid) {
      control.setAttribute("aria-describedby", error.id);
    } else {
      control.removeAttribute("aria-describedby");
    }
    return !invalid;
  };
  control.addEventListener(control instanceof HTMLSelectElement ? "change" : "input", check);
  check();
  return check;
}
