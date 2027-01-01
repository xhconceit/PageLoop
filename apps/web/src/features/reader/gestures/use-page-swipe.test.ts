import { createEvent, fireEvent, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { usePageSwipe } from "./use-page-swipe";

const finger = { pointerId: 1, isPrimary: true, pointerType: "touch", button: 0 };

function openReader() {
  const scroll = document.createElement("section");
  const ref = { current: scroll };
  const selectSection = vi.fn();
  const { rerender, unmount } = renderHook(
    ({ index, editingNote }) =>
      usePageSwipe(ref, {
        mode: "original",
        effect: "slide",
        size: "100%",
        editingNote,
        index,
        total: 4,
        selectSection,
      }),
    { initialProps: { index: 1, editingNote: false } },
  );
  return {
    scroll,
    selectSection,
    rerender: (index: number, editingNote = false) => rerender({ index, editingNote }),
    unmount,
    wheel(deltaX: number, timeStamp: number, options: WheelEventInit = {}) {
      const event = createEvent.wheel(scroll, { deltaX, ...options });
      Object.defineProperty(event, "timeStamp", { value: timeStamp });
      return fireEvent(scroll, event);
    },
    press: () => fireEvent.pointerDown(scroll, { ...finger, clientX: 240, clientY: 100 }),
    release: (clientX = 40, clientY = 100) =>
      fireEvent.pointerUp(window, { ...finger, clientX, clientY }),
  };
}

it("横滚累积后翻一页，换页后同一次滚动的惯性不会连翻，停下再滑可以继续", () => {
  const { wheel, selectSection, rerender } = openReader();
  wheel(20, 0);
  wheel(20, 16);
  expect(selectSection).not.toHaveBeenCalled();
  wheel(20, 32);
  expect(selectSection).toHaveBeenCalledExactlyOnceWith(2);
  rerender(2);
  wheel(100, 48);
  wheel(80, 130);
  wheel(72, 240);
  expect(selectSection).toHaveBeenCalledTimes(1);
  wheel(100, 550);
  expect(selectSection.mock.calls).toEqual([[2], [3]]);
});

it("指针不动，惯性减弱后再次同向发力可以翻下一页", () => {
  const { wheel, selectSection, rerender } = openReader();
  wheel(65, 10);
  rerender(2);
  wheel(40, 26);
  wheel(24, 42);
  wheel(12, 58);
  wheel(6, 74);
  expect(selectSection).toHaveBeenCalledExactlyOnceWith(2);
  wheel(2, 145);
  wheel(8, 161);
  wheel(20, 177);
  wheel(32, 193);
  expect(selectSection.mock.calls).toEqual([[2], [3]]);
});

it("抬指后的惯性短暂加速只翻一页，两秒后从同一点再滑仍可翻页", () => {
  const { wheel, selectSection, rerender } = openReader();
  wheel(60, 0);
  rerender(2);
  // 触控板从手指滑动切换到惯性阶段时，横向滚动量可能突然增大。
  wheel(24, 12);
  wheel(16, 24);
  wheel(12, 37);
  wheel(27, 62);
  wheel(26, 79);
  wheel(25, 95);
  wheel(24, 112);
  wheel(23, 129);
  wheel(22, 145);
  expect(selectSection).toHaveBeenCalledExactlyOnceWith(2);
  for (let time = 160; time < 2000; time += 16) {
    wheel(1, time);
  }
  expect(selectSection).toHaveBeenCalledTimes(1);
  wheel(3, 2040);
  wheel(10, 2056);
  wheel(20, 2072);
  wheel(32, 2088);
  expect(selectSection.mock.calls).toEqual([[2], [3]]);
});

it("触控板衰减时两帧合并成一次 8 像素的横滚，不会误翻到下一页", () => {
  const { wheel, selectSection, rerender } = openReader();
  wheel(80, 0);
  rerender(2);
  wheel(40, 140);
  wheel(18, 280);
  wheel(6, 410);
  wheel(4, 426);
  wheel(8, 459);
  for (let time = 475; time < 800; time += 16) {
    wheel(3, time);
  }
  expect(selectSection).toHaveBeenCalledExactlyOnceWith(2);
  wheel(12, 820);
  wheel(48, 836);
  expect(selectSection.mock.calls).toEqual([[2], [3]]);
});

it("零散滚动不跨停顿或目录跳页累计，卸载后不再处理横滚", () => {
  const { wheel, selectSection, rerender, unmount } = openReader();
  wheel(35, 0);
  wheel(35, 400);
  rerender(2);
  wheel(35, 416);
  expect(selectSection).not.toHaveBeenCalled();
  wheel(35, 432);
  expect(selectSection).toHaveBeenCalledExactlyOnceWith(3);
  unmount();
  wheel(-120, 800);
  expect(selectSection).toHaveBeenCalledTimes(1);
});

it("打开笔记中断拖动并清空横滚距离，关闭后只响应新手势", () => {
  const { wheel, press, release, selectSection, rerender } = openReader();
  wheel(35, 0);
  press();
  rerender(1, true);
  release();
  expect(wheel(80, 16)).toBe(true);
  press();
  rerender(1);
  release();
  wheel(35, 32);
  expect(selectSection).not.toHaveBeenCalled();
  wheel(35, 48);
  expect(selectSection).toHaveBeenCalledExactlyOnceWith(2);
  rerender(2);
  press();
  release();
  expect(selectSection.mock.calls).toEqual([[2], [3]]);
});

it("纵向滚动、缩放和框选交给原有操作，首尾页不越界", () => {
  const { wheel, scroll, selectSection, rerender } = openReader();
  expect(wheel(80, 0, { deltaY: 130 })).toBe(true);
  expect(wheel(100, 16, { ctrlKey: true })).toBe(true);
  const selection = document.createElement("button");
  selection.dataset.pdfSelecting = "";
  scroll.append(selection);
  expect(wheel(100, 32)).toBe(true);
  selection.remove();
  rerender(0);
  wheel(-100, 400);
  rerender(3);
  wheel(100, 800);
  expect(selectSection).not.toHaveBeenCalled();
  wheel(-1, 850, { deltaMode: WheelEvent.DOM_DELTA_PAGE });
  expect(selectSection).toHaveBeenCalledExactlyOnceWith(2);
});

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

function trackpad(phase: "begin" | "end" | "cancel" | "mouse", timeStamp: number) {
  const event = new CustomEvent("pageloop-scroll-phase", { detail: phase });
  Object.defineProperty(event, "timeStamp", { value: timeStamp });
  fireEvent(window, event);
}

it("整页横滑中途停住不会提前提交，抬指后忽略惯性，下一次手势仍可反向", () => {
  const { wheel, scroll, selectSection, rerender } = openReader();
  Object.defineProperty(scroll, "clientWidth", { value: 740 });
  trackpad("begin", 0);
  wheel(170, 80);
  wheel(170, 580);
  expect(selectSection).not.toHaveBeenCalled();
  trackpad("end", 750);
  expect(selectSection).toHaveBeenCalledExactlyOnceWith(2);
  rerender(2);
  wheel(340, 980);
  wheel(-400, 1190);
  expect(selectSection).toHaveBeenCalledTimes(1);
  trackpad("begin", 1200);
  wheel(-50, 1220);
  wheel(-62, 1260);
  trackpad("end", 1270);
  expect(selectSection.mock.calls).toEqual([[2], [1]]);
});

it("慢拉不足半页、向回收手、系统取消和极短滑后的惯性均不翻页", () => {
  const { wheel, scroll, selectSection } = openReader();
  Object.defineProperty(scroll, "clientWidth", { value: 740 });
  trackpad("begin", 0);
  wheel(120, 100);
  trackpad("end", 400);
  trackpad("begin", 500);
  wheel(440, 600);
  wheel(-80, 646);
  trackpad("end", 666);
  trackpad("begin", 740);
  wheel(450, 780);
  trackpad("cancel", 810);
  trackpad("begin", 940);
  wheel(16, 966);
  trackpad("end", 980);
  for (let t = 1000; t < 2700; t += 16) {
    wheel(2, t);
  }
  expect(selectSection).not.toHaveBeenCalled();
  trackpad("mouse", 2750);
  wheel(100, 2760);
  expect(selectSection).toHaveBeenCalledExactlyOnceWith(2);
});

it("横滑内夹杂少量纵向噪声仍跟手，切页或失焦后旧手势不能再提交", () => {
  const { wheel, scroll, selectSection, rerender } = openReader();
  Object.defineProperty(scroll, "clientWidth", { value: 740 });
  trackpad("begin", 0);
  wheel(210, 60);
  wheel(1, 74, { deltaY: 3 });
  wheel(180, 155);
  trackpad("end", 350);
  expect(selectSection).toHaveBeenCalledExactlyOnceWith(2);
  rerender(2);
  trackpad("begin", 360);
  wheel(360, 420);
  fireEvent.blur(window);
  trackpad("end", 450);
  trackpad("begin", 600);
  wheel(-360, 640);
  rerender(3);
  trackpad("end", 720);
  expect(selectSection).toHaveBeenCalledTimes(1);
});

it("快速扫过半页又立刻往回拉，松手以最后的回拉方向为准", () => {
  const { wheel, scroll, selectSection } = openReader();
  Object.defineProperty(scroll, "clientWidth", { value: 740 });
  trackpad("begin", 0);
  wheel(460, 44);
  wheel(-120, 80);
  trackpad("end", 88);
  expect(selectSection).not.toHaveBeenCalled();
});

it("连续轻扫时 WebKit 延迟送达抬指信号，仍能区分甩动、反向收手与停住", () => {
  const { wheel, scroll, selectSection, rerender } = openReader();
  Object.defineProperty(scroll, "clientWidth", { value: 740 });
  trackpad("begin", 5047);
  wheel(11, 5068);
  wheel(13, 5081);
  wheel(22, 5093);
  wheel(25, 5108);
  wheel(24, 5120);
  trackpad("end", 5235);
  expect(selectSection).toHaveBeenCalledExactlyOnceWith(2);
  rerender(2);
  trackpad("begin", 5400);
  wheel(-450, 5470);
  wheel(100, 5520);
  trackpad("end", 5610);
  trackpad("begin", 5700);
  wheel(-120, 5780);
  trackpad("end", 6080);
  expect(selectSection).toHaveBeenCalledTimes(1);
});

it("临近翻完时手指轻抖不会把整页拉回原位", () => {
  const { wheel, scroll, selectSection } = openReader();
  Object.defineProperty(scroll, "clientWidth", { value: 740 });
  trackpad("begin", 0);
  wheel(640, 340);
  wheel(-20, 382);
  trackpad("end", 390);
  expect(selectSection).toHaveBeenCalledExactlyOnceWith(2);
});

it("整页横滑起步允许轻微上下偏移，明显竖滑仍交给正文滚动", () => {
  const { wheel, scroll, selectSection } = openReader();
  Object.defineProperty(scroll, "clientWidth", { value: 740 });
  trackpad("begin", 0);
  expect(wheel(1, 8, { deltaY: 8 })).toBe(true);
  wheel(375, 210);
  trackpad("end", 350);
  expect(selectSection).toHaveBeenCalledExactlyOnceWith(2);
  trackpad("begin", 400);
  expect(wheel(2, 415, { deltaY: 42 })).toBe(true);
  expect(wheel(375, 610)).toBe(true);
  trackpad("end", 670);
  expect(selectSection).toHaveBeenCalledTimes(1);
});
