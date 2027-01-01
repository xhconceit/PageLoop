import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createIntersectionStub } from "../../../../test/stub-intersections";
import { useStudyDrawer } from "./use-study-drawer";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("拉宽窗口时，同批收到显示和隐藏通知后应解除抽屉", () => {
  const { Observer, watches } = createIntersectionStub();
  vi.stubGlobal("IntersectionObserver", Observer);
  const { result } = renderHook(() => useStudyDrawer(false));
  result.current.bar.current = document.createElement("nav");
  act(() => result.current.openFrom(document.createElement("button")));
  const [notify] = watches;
  if (!notify) {
    throw new Error("打开抽屉后应监听工具栏");
  }
  act(() => notify([{ isIntersecting: true }, { isIntersecting: false }]));
  expect(result.current.active).toBe(false);
});

it("快速重新打开抽屉时，已解除订阅的工具栏回调不能关闭新抽屉", () => {
  const { Observer, watches } = createIntersectionStub();
  vi.stubGlobal("IntersectionObserver", Observer);
  const { result } = renderHook(() => useStudyDrawer(false));
  result.current.bar.current = document.createElement("nav");
  const button = document.createElement("button");
  act(() => result.current.openFrom(button));
  act(() => result.current.close());
  act(() => result.current.finishClose());
  act(() => result.current.openFrom(button));

  const [previous, current] = watches;
  if (!previous || !current) {
    throw new Error("两次打开抽屉均应监听对应工具栏");
  }
  act(() => previous([{ isIntersecting: false }]));
  expect(result.current.open).toBe(true);
  act(() => current([{ isIntersecting: false }]));
  expect(result.current.active).toBe(false);
});

it("离开阅读页后迟到的关闭事件不再定位旧教材", () => {
  const locate = vi.fn();
  const { result, unmount } = renderHook(() => useStudyDrawer(false));
  act(() => result.current.openFrom(document.createElement("button")));
  act(() => result.current.close(locate));
  const finishClose = result.current.finishClose;
  unmount();

  act(() => finishClose());
  expect(locate).not.toHaveBeenCalled();
});

it("重新打开再关闭时，只有新抽屉的关闭事件可以执行定位", () => {
  const previous = vi.fn();
  const current = vi.fn();
  const { result } = renderHook(() => useStudyDrawer(false));
  const button = document.createElement("button");
  act(() => result.current.openFrom(button));
  act(() => result.current.close(previous));
  const finishPrevious = result.current.finishClose;

  act(() => result.current.openFrom(button));
  act(() => result.current.close(current));
  const finishCurrent = result.current.finishClose;
  act(() => finishPrevious());
  expect(previous).not.toHaveBeenCalled();
  expect(current).not.toHaveBeenCalled();
  expect(result.current.active).toBe(true);

  act(() => finishCurrent());
  expect(current).toHaveBeenCalledTimes(1);
  expect(result.current.active).toBe(false);
});
