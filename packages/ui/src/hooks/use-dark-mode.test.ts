import { renderHook, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";
import { useDarkMode } from "./use-dark-mode";

it("主题读数随根元素的深色标记变化，其他样式类不影响结果", async () => {
  const root = document.documentElement;
  const { result, unmount } = renderHook(useDarkMode, { reactStrictMode: true });
  try {
    expect(result.current).toBe(false);
    root.classList.add("dark");
    await waitFor(() => expect(result.current).toBe(true));
    root.classList.add("compact");
    root.classList.remove("dark");
    await waitFor(() => expect(result.current).toBe(false));
  } finally {
    unmount();
    root.classList.remove("compact", "dark");
  }
});
