import { useDarkMode } from "@pageloop/ui/hooks/use-dark-mode";

export function useTheme() {
  const dark = useDarkMode();

  function toggleTheme() {
    const nextDark = document.documentElement.classList.toggle("dark");

    try {
      localStorage.setItem("pageloop-theme", nextDark ? "dark" : "light");
    } catch {
      // 存储不可用时，本次切换仍然生效。
    }
  }

  return {
    dark,
    toggleTheme,
  };
}
