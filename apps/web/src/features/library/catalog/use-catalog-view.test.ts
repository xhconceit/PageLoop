import { act, renderHook } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { createIntersectionStub } from "../../../../test/stub-intersections";
import { useCatalogView } from "./use-catalog-view";

vi.mock("react-router", () => ({
  useOutletContext: () => ({ catalog: null, saveCatalog: vi.fn() }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

it("预览卡一次报告多个可见性变化时，页头采用最新结果并忽略旧卡片的通知", () => {
  const { Observer, watches } = createIntersectionStub();
  vi.stubGlobal("IntersectionObserver", Observer);
  const controls = {
    search: createRef<HTMLInputElement>(),
    importButton: createRef<HTMLButtonElement>(),
  };
  const { result } = renderHook(() => useCatalogView([], controls));
  const detach = result.current.watchCard(document.createElement("article"));
  const [notify] = watches;
  if (!notify) {
    throw new Error("资料卡挂载时应开始监听");
  }
  act(() => notify([{ isIntersecting: true }, { isIntersecting: false }]));
  expect(result.current.compact).toBe(true);
  detach();
  act(() => notify([{ isIntersecting: true }]));
  expect(result.current.compact).toBe(true);
});
