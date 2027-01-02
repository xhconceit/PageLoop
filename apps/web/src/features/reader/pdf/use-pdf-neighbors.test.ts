import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { acquirePdf } from "../../../shared/documents/pdf/pdf-document";
import { usePdfNeighbors } from "./use-pdf-neighbors";

const { openPdf } = vi.hoisted(() => ({ openPdf: vi.fn() }));

vi.mock("@pageloop/reader/pdf", () => ({ openPdf }));

beforeEach(() => {
  openPdf.mockReset();
});

function pdfPage(promise = Promise.resolve()) {
  const cancel = vi.fn();
  const render = vi.fn(() => ({ promise, cancel }));
  const getViewport = ({ scale }: { scale: number }) => ({
    width: 600 * scale,
    height: 1000 * scale,
  });
  return { getViewport, render, cancel, cleanup: vi.fn() };
}

function documentTask(getPage = vi.fn(async (_number: number) => pdfPage())) {
  return { promise: Promise.resolve({ getPage }), destroy: vi.fn(async () => {}) };
}

function delayedPage() {
  let finish = () => {};
  const page = pdfPage(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  return { ...page, finish };
}

it("复用阅读区的原件，首次只预绘左右两页，快速跳转时保留仍相邻的画布", async () => {
  const file = new Blob(["教材"]);
  const left = delayedPage();
  const beyond = delayedPage();
  const pages = new Map([
    [1, left],
    [4, beyond],
  ]);
  const getPage = vi.fn(async (number: number) => pages.get(number) ?? pdfPage());
  const task = documentTask(getPage);
  openPdf.mockReturnValue(task);
  const reader = new AbortController();
  await acquirePdf(file, reader.signal);
  const { result, rerender, unmount } = renderHook(
    (index: number) => usePdfNeighbors(file, index, 4),
    {
      initialProps: 1,
      reactStrictMode: true,
    },
  );
  await waitFor(() => expect(result.current.current.has(2)).toBe(true));
  expect(getPage.mock.calls).toEqual(expect.arrayContaining([[1], [3]]));
  expect(getPage).toHaveBeenCalledTimes(2);
  left.finish();
  await waitFor(() => expect(beyond.render).toHaveBeenCalledTimes(1));
  expect(result.current.current.size).toBe(2);
  const right = result.current.current.get(2);
  expect(result.current.current.get(0)).toMatchObject({ width: 960, height: 1600 });
  expect(right).toBeInstanceOf(HTMLCanvasElement);
  rerender(3);
  expect(result.current.current.size).toBe(1);
  expect(result.current.current.get(2)).toBe(right);
  expect(getPage).toHaveBeenCalledTimes(3);
  expect(openPdf).toHaveBeenCalledTimes(1);
  unmount();
  expect(result.current.current.size).toBe(0);
  expect(task.destroy).not.toHaveBeenCalled();
  reader.abort();
  expect(task.destroy).toHaveBeenCalledTimes(1);
});

it("切换教材取消未完成的预览，旧画布迟到也不会替换同页码的新预览，关闭后清空", async () => {
  const slow = delayedPage();
  const previous = documentTask(vi.fn(async (_number: number) => slow));
  openPdf.mockReturnValueOnce(previous).mockReturnValueOnce(documentTask());
  const { result, rerender } = renderHook((file: Blob | undefined) => usePdfNeighbors(file, 0, 2), {
    initialProps: new Blob(["旧教材"]),
  });
  await waitFor(() => expect(slow.render).toHaveBeenCalledTimes(1));
  rerender(new Blob(["新教材"]));
  expect(slow.cancel).toHaveBeenCalledTimes(1);
  expect(previous.destroy).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(result.current.current.has(1)).toBe(true));
  const current = result.current.current.get(1);
  await act(async () => slow.finish());
  expect(result.current.current.get(1)).toBe(current);
  rerender(undefined);
  expect(result.current.current.size).toBe(0);
});

it("一侧预绘失败时另一侧仍可翻阅，翻页后取消离开范围的请求", async () => {
  const file = new Blob(["教材"]);
  const pending = pdfPage(new Promise<void>(() => {}));
  const getPage = vi
    .fn(async (_number: number) => pdfPage())
    .mockRejectedValueOnce(new Error("坏页"))
    .mockResolvedValueOnce(pdfPage())
    .mockResolvedValueOnce(pending);
  openPdf.mockReturnValue(documentTask(getPage));
  const { result, rerender, unmount } = renderHook(
    (index: number) => usePdfNeighbors(file, index, 5),
    {
      initialProps: 1,
    },
  );
  await waitFor(() => expect(pending.render).toHaveBeenCalledTimes(1));
  expect(result.current.current.size).toBe(1);
  rerender(0);
  expect(pending.cancel).toHaveBeenCalledTimes(1);
  rerender(4);
  await waitFor(() => expect([...result.current.current.keys()]).toEqual([3]));
  unmount();
});

it("串行准备前方两页，连续三次翻页及回翻复用画布，反向后提前准备前面的页", async () => {
  const file = new Blob(["教材"]);
  const second = delayedPage();
  const getPage = vi.fn(async (number: number) => (number === 6 ? second : pdfPage()));
  openPdf.mockReturnValue(documentTask(getPage));
  const { result, rerender } = renderHook((index: number) => usePdfNeighbors(file, index, 11), {
    initialProps: 3,
  });
  const previews = result.current.current;
  await waitFor(() => expect(second.render).toHaveBeenCalledTimes(1));
  expect(getPage).not.toHaveBeenCalledWith(7);
  second.finish();
  await waitFor(() => expect(previews.has(6)).toBe(true));
  expect(previews.size).toBe(4);
  const fourth = previews.get(4);
  const fifth = previews.get(5);
  const sixth = previews.get(6);
  rerender(4);
  expect(previews.get(4)).toBe(fourth);
  rerender(5);
  expect(previews.get(5)).toBe(fifth);
  rerender(6);
  expect(previews.get(6)).toBe(sixth);
  await waitFor(() => expect(previews.has(9)).toBe(true));
  expect(previews.size).toBe(5);
  expect(previews.get(5)).toBe(fifth);
  rerender(5);
  expect(previews.get(5)).toBe(fifth);
  expect(previews.get(6)).toBe(sixth);
  await waitFor(() => expect([...previews.keys()].sort()).toEqual([2, 3, 4, 5, 6]));
});

it("顺序翻页不重启仍在绘制的前方预览，卸载时取消并停止后续预绘", async () => {
  const file = new Blob(["教材"]);
  const pending = delayedPage();
  const getPage = vi.fn(async (number: number) => (number === 4 ? pending : pdfPage()));
  openPdf.mockReturnValue(documentTask(getPage));
  const { result, rerender, unmount } = renderHook(
    (index: number) => usePdfNeighbors(file, index, 5),
    {
      initialProps: 0,
    },
  );
  await waitFor(() => expect(pending.render).toHaveBeenCalledTimes(1));
  rerender(1);
  await waitFor(() => expect(result.current.current.has(0)).toBe(true));
  expect(pending.cancel).not.toHaveBeenCalled();
  expect(pending.render).toHaveBeenCalledTimes(1);
  unmount();
  expect(pending.cancel).toHaveBeenCalledTimes(1);
  await act(async () => pending.finish());
  expect(result.current.current.size).toBe(0);
  expect(getPage).not.toHaveBeenCalledWith(5);
});
