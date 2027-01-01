import { createIcon } from "./icons.js";
import { createButton } from "./ui/button.js";

const THEME_KEY = document.documentElement.dataset.themeKey || "pageloop-theme-v1";
const isPreviewMode = new URLSearchParams(window.location.search).get("preview") === "1";
const themes = new Map();
let scope;

export function isDarkTheme() {
  return document.documentElement.classList.contains("theme-dark");
}

export function createThemeButton() {
  const text = document.createElement("span");
  text.className = "theme-label";
  text.textContent = "深色模式";
  const button = createButton(
    { variant: "theme", size: "xs", shape: "pill", label: text.textContent },
    createIcon("moon", { size: "xs" }),
    text,
  );
  button.dataset.action = "toggle-theme";
  button.setAttribute("aria-pressed", String(isDarkTheme()));
  return button;
}

export function syncThemeColorMeta() {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    return;
  }
  const canvasColor = getComputedStyle(document.documentElement)
    .getPropertyValue("--color-bg-canvas")
    .trim();
  if (canvasColor) {
    meta.setAttribute("content", canvasColor);
  }
}

function applyThemeClass(dark) {
  document.documentElement.classList.toggle("theme-dark", dark);
  syncThemeColorMeta();
  window.dispatchEvent(new CustomEvent("pl:theme-change", { detail: { dark } }));
}

// 随资料库切换外观。预览继承进入时的主题，退出时丢弃预览中的更改。
export function syncThemeScope(platform, preview) {
  const demo = platform + "-demo";
  const next = preview ? demo : platform;
  if (next === scope) {
    return;
  }
  if (!scope) {
    themes.set(platform, isDarkTheme());
  } else if (platform === "desktop" && !isPreviewMode && !themes.has(platform)) {
    // 从 Web 版首次进入桌面版时才读取本地偏好。
    try {
      themes.set(platform, window.localStorage.getItem(THEME_KEY) === "dark");
    } catch {
      themes.set(platform, false);
    }
  }
  if (!preview) {
    themes.delete(demo);
  }
  scope = next;
  applyThemeClass(themes.get(scope) ?? themes.get(platform) ?? false);
}

function saveDesktopTheme(retry = false) {
  if (isPreviewMode || !themes.has("desktop")) {
    return;
  }
  const notify = (detail) => window.dispatchEvent(new CustomEvent("pl:toast", { detail }));
  try {
    localStorage.setItem(THEME_KEY, themes.get("desktop") ? "dark" : "light");
    if (retry) {
      notify({ message: "已保存桌面版主题", tone: "success", notice: true });
    }
  } catch {
    notify({
      message: "桌面版主题暂未保存，重新打开时可能还原。",
      tone: "error",
      undoLabel: "重试",
      onUndo: () => saveDesktopTheme(true),
    });
  }
}

export function toggleTheme() {
  const nextDark = !(themes.get(scope) ?? isDarkTheme());
  const target = scope;
  themes.set(target, nextDark);
  if (target === "desktop") {
    saveDesktopTheme();
  }
  const apply = () => {
    if (target === scope && themes.get(target) === nextDark && isDarkTheme() !== nextDark) {
      applyThemeClass(nextDark);
    }
  };
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced || typeof document.startViewTransition !== "function") {
    apply();
  } else {
    try {
      const transition = document.startViewTransition(apply);
      // 连续切换可以跳过过渡，始终以最后一次选择为准。
      transition.ready.catch(() => {});
      transition.finished.catch(apply);
    } catch {
      apply();
    }
  }
  return nextDark;
}
