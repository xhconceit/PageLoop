import { createIcon } from "../icons.js";
import { createButton } from "./button.js";

export function bindPager(button, turn, signal) {
  let timer;
  let suppress = false;
  let hold;
  function stop() {
    window.clearTimeout(timer);
    timer = null;
    hold?.abort();
    hold = null;
  }
  function cancel() {
    if (timer) {
      suppress = true;
    }
    stop();
  }
  function canRepeat() {
    return (
      hold &&
      button.isConnected &&
      !button.disabled &&
      button.checkVisibility() &&
      !button.closest('[aria-disabled="true"]')
    );
  }
  function repeat() {
    suppress = true;
    if (canRepeat()) {
      turn();
    }
    if (canRepeat()) {
      timer = window.setTimeout(repeat, 160);
    } else {
      stop();
    }
  }
  button.addEventListener(
    "pointerdown",
    (event) => {
      if (event.button !== 0 || !event.isPrimary) {
        return;
      }
      stop();
      suppress = false;
      // 只有按住时才需要监听全局中断。松开、取消或销毁后立即解绑。
      hold = new AbortController();
      window.addEventListener("blur", cancel, { signal: hold.signal });
      document.addEventListener("visibilitychange", cancel, { signal: hold.signal });
      timer = window.setTimeout(repeat, 450);
    },
    { signal },
  );
  button.addEventListener("pointerup", stop, { signal });
  button.addEventListener(
    "pointermove",
    (event) => {
      if (!timer) {
        return;
      }
      const rect = button.getBoundingClientRect();
      if (
        event.clientX < rect.left ||
        event.clientX >= rect.right ||
        event.clientY < rect.top ||
        event.clientY >= rect.bottom
      ) {
        cancel();
      }
    },
    { signal },
  );
  for (const type of ["pointerleave", "pointercancel", "lostpointercapture", "blur"]) {
    button.addEventListener(type, cancel, { signal });
  }
  button.addEventListener(
    "contextmenu",
    (event) => {
      if (timer) {
        event.preventDefault();
      }
    },
    { signal },
  );
  signal?.addEventListener("abort", cancel, { once: true });
  button.addEventListener(
    "click",
    (event) => {
      if (!suppress || event.detail === 0) {
        turn();
      }
      suppress = false;
    },
    { signal },
  );
  return cancel;
}

export function createPager({
  page = 1,
  total,
  label = "分页",
  labels = {},
  className = "",
  onPageChange,
  repeatOnHold = false,
  disabled = false,
  signal,
}) {
  const count = Number.isInteger(total) && total > 0 ? total : 0;
  let current = Math.min(count, Math.max(1, Number.isFinite(page) ? Math.trunc(page) : 1));
  const nav = document.createElement("nav");
  nav.className = `pager pager--steps ${className}`.trim();
  nav.setAttribute("aria-label", label);
  const status = document.createElement("span");
  status.className = "pager__status";
  const value = document.createElement("span");
  value.tabIndex = -1;
  value.setAttribute("role", "status");
  value.setAttribute("aria-live", "polite");
  value.setAttribute("aria-atomic", "true");

  const format = labels.status ?? ((page, total) => `${page} / ${total} 页`);
  if (count) {
    // 末页文案预留读数宽度，避免首尾按钮随页码改变位置。
    const extent = document.createElement("span");
    extent.setAttribute("aria-hidden", "true");
    extent.textContent = format(count, count);
    status.append(extent);
  }
  status.append(value);

  const controls = [-1, 1].map((step) => {
    const name = step < 0 ? labels.previous ?? "上一页" : labels.next ?? "下一页";
    const button = createButton(
      { variant: "tool", size: "xs", shape: "circle", label: name },
      createIcon(step < 0 ? "chevron-left" : "chevron-right", { size: "xs" }),
    );
    const move = () => {
      if (button.disabled || nav.ariaDisabled === "true") {
        return;
      }
      current += step;
      render();
      onPageChange?.(current);
    };
    if (repeatOnHold) {
      button.title = `${name}（按住连续翻页）`;
      bindPager(button, move, signal);
    } else {
      button.addEventListener("click", move, { signal });
    }
    return button;
  });

  function render() {
    value.textContent = count ? format(current, count) : labels.empty ?? "暂无页码";
    controls.forEach((button, index) => {
      const locked = disabled || !count || current === (index === 0 ? 1 : count);
      if (locked && button === document.activeElement) {
        value.focus({ preventScroll: true });
      }
      button.disabled = locked;
    });
  }
  nav.append(controls[0], status, controls[1]);
  render();
  return nav;
}
