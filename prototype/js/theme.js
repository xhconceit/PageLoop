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

export function toggleTheme() {
  const nextDark = !(themes.get(scope) ?? isDarkTheme());
  const target = scope;
  themes.set(target, nextDark);
  if (target === "desktop" && !isPreviewMode) {
    try {
      window.localStorage.setItem(THEME_KEY, nextDark ? "dark" : "light");
    } catch {
      // 无痕或存储受限时保持内存态
    }
  }
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (prefersReduced) {
    applyThemeClass(nextDark);
  } else {
    document.startViewTransition(() => {
      if (target === scope && themes.get(scope) === nextDark) {
        applyThemeClass(nextDark);
      }
    });
  }
  return nextDark;
}
