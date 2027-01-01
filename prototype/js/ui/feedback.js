import { createIcon } from "../icons.js";

export function createBadge({ variant = "neutral", className = "" } = {}, ...children) {
  const badge = document.createElement("span");
  badge.className = `badge badge--${variant} ${className}`.trim();
  badge.append(...children);
  return badge;
}

// 错误由 alert 立即播报。复用同一节点时不要留下上一状态的播报优先级。
export function setFeedbackRole(node, role = "status") {
  node.setAttribute("role", role);
  if (role === "status" || role === "log") {
    node.setAttribute("aria-live", "polite");
  } else {
    node.removeAttribute("aria-live");
  }
}

export function createBanner(
  { variant, role = variant === "error" ? "alert" : "status", className = "" },
  ...children
) {
  const banner = document.createElement("div");
  banner.className = `banner banner--${variant} ${className}`.trim();
  setFeedbackRole(banner, role);
  const message = document.createElement("div");
  message.className = "banner__message";
  message.append(...children);
  banner.append(createIcon(variant === "error" ? "close" : "check"), message);
  return banner;
}

// 已有等价文字时设为 decorative，避免把同一阅读位置播报两次。
export function createProgress({
  value = 0,
  max = 100,
  label = "进度",
  valueText,
  size = "md",
  showPercentage = true,
  decorative = false,
  className = "",
}) {
  const bar = document.createElement("span");
  bar.className = `progress ${className}`.trim();
  bar.dataset.size = size;
  if (decorative) {
    bar.setAttribute("aria-hidden", "true");
  } else {
    bar.setAttribute("role", "progressbar");
    bar.setAttribute("aria-label", label);
    bar.setAttribute("aria-valuemin", "0");
  }
  const track = document.createElement("span");
  track.className = "progress__track";
  const fill = document.createElement("span");
  fill.className = "progress__fill";
  track.append(fill);
  bar.append(track);
  if (showPercentage) {
    const number = document.createElement("span");
    number.className = "progress__label";
    bar.append(number);
  }
  setProgressValue(bar, { value, max, valueText });
  return bar;
}

// 进度未知时传 null。更新常驻轨道，保留宽度过渡和辅助技术的读数。
export function setProgressValue(bar, { value, max = 100, valueText }) {
  const pending = value === null;
  const total = Number.isFinite(max) && max > 0 ? max : 100;
  const current = Number.isFinite(value) ? Math.min(total, Math.max(0, value)) : 0;
  const ratio = (current / total) * 100;
  bar.toggleAttribute("data-indeterminate", pending);
  bar.style.setProperty("--_ratio", `${ratio}%`);
  if (bar.hasAttribute("role")) {
    bar.setAttribute("aria-valuemax", String(total));
    if (pending) {
      bar.removeAttribute("aria-valuenow");
    } else {
      bar.setAttribute("aria-valuenow", String(current));
    }
    if (valueText) {
      bar.setAttribute("aria-valuetext", valueText);
    } else {
      bar.removeAttribute("aria-valuetext");
    }
  }
  const number = bar.querySelector(".progress__label");
  if (number) {
    number.textContent = pending ? "" : `${Math.round(ratio)}%`;
  }
}
