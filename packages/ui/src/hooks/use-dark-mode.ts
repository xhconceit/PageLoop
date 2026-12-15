import { useSyncExternalStore } from "react";

function subscribe(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributeFilter: ["class"] });
  return () => observer.disconnect();
}

function isDark() {
  return document.documentElement.classList.contains("dark");
}

// 预加载脚本和各页面都可以切换根节点主题，按钮跟随实际生效的主题。
export function useDarkMode() {
  return useSyncExternalStore(subscribe, isDark, () => false);
}
