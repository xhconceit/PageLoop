import { useState } from "react";

export function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));

  function toggleTheme() {
    const nextDark = document.documentElement.classList.toggle("dark");

    setDark(nextDark);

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
