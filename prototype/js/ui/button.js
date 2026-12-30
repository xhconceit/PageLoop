export function buttonClasses({
  variant = "secondary",
  tone,
  size = "md",
  shape = "rect",
  className = "",
} = {}) {
  const danger = tone === "danger" && (variant === "tool" || variant === "link");
  return [
    "btn",
    `btn--${variant}`,
    `btn--${size}`,
    `btn--${shape}`,
    danger && "btn--tone-danger",
    className,
  ]
    .filter(Boolean)
    .join(" ");
}

function blockDisabled(event) {
  if (event.currentTarget.getAttribute("aria-disabled") === "true") {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}

// 路由入口保留原生链接语义和中键打开能力。卡片、列表项只需按钮交互，外观由内容决定。
export function createButton(
  { as = "button", type = "button", label, disabled = false, onClick, unstyled, ...appearance } = {},
  ...children
) {
  const link = as === "a";
  const node = document.createElement(link ? "a" : "button");
  node.className = unstyled ? appearance.className ?? "" : buttonClasses(appearance);
  if (link) {
    if (disabled) {
      node.setAttribute("aria-disabled", "true");
      node.tabIndex = -1;
    }
    node.addEventListener("auxclick", blockDisabled, true);
  } else {
    node.type = type;
    node.disabled = disabled;
  }
  if (label) {
    node.setAttribute("aria-label", label);
  }
  node.addEventListener("click", blockDisabled, true);
  if (onClick) {
    node.addEventListener("click", onClick);
  }
  node.append(...children);
  return node;
}
