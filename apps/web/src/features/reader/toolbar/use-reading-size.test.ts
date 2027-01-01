import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useReadingSize } from "./use-reading-size";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("字号和 PDF 缩放分别恢复已有偏好，切换模式不会互相覆盖", () => {
  const stored = new Map([
    ["pageloop-reading-size", "大"],
    ["pageloop-pdf-zoom", "150%"],
  ]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
  const { result, rerender } = renderHook(useReadingSize, { initialProps: false });
  expect(result.current.value).toBe("大");
  act(() => result.current.change("小"));
  rerender(true);
  expect(result.current.value).toBe("150%");
  act(() => result.current.change("75%"));
  rerender(false);
  expect(result.current.value).toBe("小");
  expect(stored.get("pageloop-reading-size")).toBe("小");
  expect(stored.get("pageloop-pdf-zoom")).toBe("75%");
});

it("无效偏好回退到默认值，禁止本地存储时仍能调整阅读大小", () => {
  vi.stubGlobal("localStorage", {
    getItem(key: string) {
      if (key === "pageloop-reading-size") {
        return "150%";
      }
      throw new Error("禁止读取");
    },
    setItem() {
      throw new Error("禁止写入");
    },
  });
  const { result, rerender } = renderHook(useReadingSize, { initialProps: false });
  expect(result.current.value).toBe("标准");
  act(() => result.current.change("特大"));
  rerender(true);
  expect(result.current.value).toBe("100%");
  act(() => result.current.change("200%"));
  expect(result.current.value).toBe("200%");
  rerender(false);
  expect(result.current.value).toBe("特大");
});
