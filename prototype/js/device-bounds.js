// 原生顶层元素使用布局视口。设备预览时将其限制在应用可用区域内。
export function observeDeviceBounds(stage) {
  const root = document.documentElement;
  const shell = stage.querySelector(".app-shell");
  const gap = parseFloat(getComputedStyle(root).getPropertyValue("--space-2"));
  const px = (element, key, value) => element.style.setProperty(`--_${key}`, `${value}px`);
  const place = (panel, rect) => {
    const anchor = document.querySelector(`[popovertarget="${CSS.escape(panel.id)}"]`);
    if (!anchor) {
      return;
    }
    const button = anchor.getBoundingClientRect();
    const x = Math.min(rect.right - gap, button.right) - panel.offsetWidth;
    const below = button.bottom + gap;
    const above = button.top - gap - panel.offsetHeight;
    const y = below + panel.offsetHeight <= rect.bottom - gap ? below : above;
    px(panel, "pop-left", Math.max(rect.left + gap, x));
    px(panel, "pop-top", Math.max(rect.top + gap, y));
  };
  const update = () => {
    const framed = stage.dataset.device !== "full";
    root.toggleAttribute("data-framed", framed);
    if (!framed) {
      return;
    }
    const r = shell.getBoundingClientRect();
    px(root, "screen-left", r.left);
    px(root, "screen-top", r.top);
    px(root, "screen-width", r.width);
    px(root, "screen-height", r.height);
    px(root, "screen-right", window.innerWidth - r.right);
    px(root, "screen-bottom", window.innerHeight - r.bottom);
    for (const panel of stage.querySelectorAll(":popover-open")) {
      place(panel, r);
    }
  };
  const observer = new ResizeObserver(update);
  observer.observe(stage);
  observer.observe(shell);
  stage.addEventListener(
    "beforetoggle",
    (event) => {
      if (event.newState === "open" && event.target.matches("[popover]")) {
        requestAnimationFrame(update);
      }
    },
    true,
  );
  window.addEventListener("pagehide", () => observer.disconnect());
  window.addEventListener("pageshow", () => {
    observer.observe(stage);
    observer.observe(shell);
  });
  update();
  return update;
}
