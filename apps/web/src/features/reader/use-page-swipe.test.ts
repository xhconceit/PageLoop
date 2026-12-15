import { fireEvent, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { usePageSwipe } from "./use-page-swipe";

const finger = { pointerId: 1, isPrimary: true, pointerType: "touch", button: 0 };

function openReader() {
  const scroll = document.createElement("section");
  const ref = { current: scroll };
  const selectSection = vi.fn();
  const { rerender, unmount } = renderHook(
    (index) =>
      usePageSwipe(ref, {
        mode: "original",
        size: "100%",
        editingNote: false,
        index,
        total: 4,
        selectSection,
      }),
    { initialProps: 1 },
  );
  return {
    scroll,
    selectSection,
    rerender,
    unmount,
    press: () => fireEvent.pointerDown(scroll, { ...finger, clientX: 240, clientY: 100 }),
    release: (clientX = 40, clientY = 100) =>
      fireEvent.pointerUp(window, { ...finger, clientX, clientY }),
  };
}

it("轻微移动、斜滑或先纵向拖动再横移均不翻页，下一次横滑仍可翻页", () => {
  const { scroll, press, release, selectSection } = openReader();
  press();
  release(216);
  press();
  release(120, 200);
  press();
  fireEvent.pointerMove(window, { ...finger, clientX: 235, clientY: 140 });
  release();
  press();
  fireEvent.scroll(scroll);
  release();
  expect(selectSection).not.toHaveBeenCalled();
  press();
  release();
  expect(selectSection).toHaveBeenCalledExactlyOnceWith(2);
});

it("第二根手指落下、窗口失焦或按 Escape 后，松手不会翻页", () => {
  const { press, release, selectSection } = openReader();
  press();
  fireEvent.pointerDown(window, { ...finger, pointerId: 2, isPrimary: false });
  release();
  press();
  fireEvent.blur(window);
  release();
  press();
  fireEvent.keyDown(window, { key: "Escape" });
  release();
  expect(selectSection).not.toHaveBeenCalled();
});

it("拖动期间从目录切页或关闭阅读区后松手，不再触发旧页的翻页操作", () => {
  const { press, release, selectSection, rerender, unmount } = openReader();
  press();
  rerender(3);
  release();
  press();
  unmount();
  release(400);
  expect(selectSection).not.toHaveBeenCalled();
});
