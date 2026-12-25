const THEME_KEY = document.documentElement.dataset.themeKey || "pageloop-theme-v1";
const isPreviewMode = new URLSearchParams(window.location.search).get("preview") === "1";

export function isDarkTheme() {
  return document.documentElement.classList.contains("theme-dark");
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
  if (!isPreviewMode) {
    try {
      window.localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
    } catch {
      // 无痕或存储受限时保持内存态
    }
  }
  window.dispatchEvent(new CustomEvent("pl:theme-change", { detail: { dark } }));
}

export function toggleTheme() {
  const nextDark = !isDarkTheme();
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (typeof document.startViewTransition === "function" && !prefersReduced) {
    try {
      document.startViewTransition(() => {
        applyThemeClass(nextDark);
      });
      return nextDark;
    } catch {
      // 回退为直接切换
    }
  }
  applyThemeClass(nextDark);
  return nextDark;
}

export function initTheme() {
  syncThemeColorMeta();
}
