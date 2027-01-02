import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { acquirePdf } from "../../../shared/documents/pdf/pdf-document";
import { usePdfPage } from "./use-pdf-page";

const { openPdf, pdfPageLayout } = vi.hoisted(() => ({
  openPdf: vi.fn(),
  pdfPageLayout: vi.fn(),
}));

vi.mock("@pageloop/reader/pdf", () => ({ openPdf, pdfPageLayout }));

beforeEach(() => {
  openPdf.mockReset();
  pdfPageLayout.mockReset();
});

function documentTask(title: string) {
  const getPage = vi.fn(async (number: number) => ({ title, number }));
  return { promise: Promise.resolve({ getPage }), destroy: vi.fn(async () => {}) };
}

it("切换到另一份 PDF 的同一页时，先隐藏旧页，再显示新文档的内容", async () => {
  const previous = documentTask("旧教材");
  openPdf.mockReturnValueOnce(previous).mockReturnValueOnce(documentTask("新教材"));
  pdfPageLayout.mockImplementation(async (page) => ({ page }));
  const { result, rerender } = renderHook((file: Blob) => usePdfPage(file, 1), {
    initialProps: new Blob(["A"]),
  });
  await waitFor(() => expect(result.current).toMatchObject({ page: { title: "旧教材" } }));

  rerender(new Blob(["B"]));
  expect(result.current).toBe("pending");
  expect(previous.destroy).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(result.current).toMatchObject({ page: { title: "新教材" } }));
});

it("打开失败后换用有效 PDF，失败状态只属于原文件", async () => {
  openPdf
    .mockImplementationOnce(() => {
      throw new Error("损坏的 PDF");
    })
    .mockReturnValueOnce(documentTask("新教材"));
  pdfPageLayout.mockResolvedValue({ width: 320 });
  const { result, rerender } = renderHook((file: Blob) => usePdfPage(file, 1), {
    initialProps: new Blob(["bad"]),
  });
  await waitFor(() => expect(result.current).toBe("failed"));

  rerender(new Blob(["good"]));
  expect(result.current).toBe("pending");
  await waitFor(() => expect(result.current).toMatchObject({ width: 320 }));
});

it("快速翻页时旧页迟到的错误不覆盖已显示的下一页，离开时释放文档", async () => {
  const task = documentTask("教材");
  openPdf.mockReturnValue(task);
  let fail: (reason: Error) => void = () => {};
  const slowLayout = new Promise<never>((_, reject) => {
    fail = reject;
  });
  pdfPageLayout.mockReturnValueOnce(slowLayout).mockResolvedValueOnce({ width: 640 });
  const file = new Blob(["PDF"]);
  const { result, rerender, unmount } = renderHook((page: number) => usePdfPage(file, page), {
    initialProps: 1,
  });
  await waitFor(() => expect(pdfPageLayout).toHaveBeenCalledTimes(1));

  rerender(2);
  await waitFor(() => expect(result.current).toMatchObject({ width: 640 }));
  await act(async () => fail(new Error("第一页失败")));
  expect(result.current).toMatchObject({ width: 640 });
  expect(openPdf).toHaveBeenCalledTimes(1);
  unmount();
  expect(task.destroy).toHaveBeenCalledTimes(1);
});

it("快速翻回刚刚加载失败的一页，重试期间不重放旧错误", async () => {
  openPdf.mockReturnValue(documentTask("教材"));
  pdfPageLayout
    .mockRejectedValueOnce(new Error("首次加载第一页失败"))
    .mockReturnValueOnce(new Promise<never>(() => {}))
    .mockResolvedValueOnce({ width: 1024 });
  const file = new Blob(["PDF"]);
  const { result, rerender } = renderHook((page: number) => usePdfPage(file, page), {
    initialProps: 1,
  });
  await waitFor(() => expect(result.current).toBe("failed"));
  rerender(2);
  await waitFor(() => expect(pdfPageLayout).toHaveBeenCalledTimes(2));
  rerender(1);
  expect(result.current).toBe("pending");
  await waitFor(() => expect(result.current).toMatchObject({ width: 1024 }));
});

it("关闭再重新打开同一个 PDF 时使用新文档，不再访问已销毁文档的同页内容", async () => {
  const previous = documentTask("首次打开");
  openPdf.mockReturnValueOnce(previous).mockReturnValueOnce(documentTask("再次打开"));
  pdfPageLayout.mockImplementation(async (page) => ({ page }));
  const file = new Blob(["PDF"]);
  const { result, rerender } = renderHook((source: Blob | undefined) => usePdfPage(source, 1), {
    initialProps: file,
  });
  await waitFor(() => expect(result.current).toMatchObject({ page: { title: "首次打开" } }));

  rerender(undefined);
  expect(result.current).toBeUndefined();
  expect(previous.destroy).toHaveBeenCalledTimes(1);
  rerender(file);
  expect(result.current).toBe("pending");
  await waitFor(() => expect(result.current).toMatchObject({ page: { title: "再次打开" } }));
  expect((await previous.promise).getPage).toHaveBeenCalledTimes(1);
});

it("阅读区、摘录预览和文字识别共用文档，最后一处退出才销毁", async () => {
  const task = documentTask("图文教材");
  openPdf.mockReturnValue(task);
  pdfPageLayout.mockResolvedValue({ width: 640 });
  const file = new Blob(["PDF"]);
  const preview = new AbortController();
  const recognition = new AbortController();
  const { result, unmount } = renderHook(() => usePdfPage(file, 1));
  await waitFor(() => expect(result.current).toMatchObject({ width: 640 }));
  const source = await acquirePdf(file, preview.signal);
  expect(await acquirePdf(file, recognition.signal)).toBe(source);
  expect(openPdf).toHaveBeenCalledTimes(1);

  preview.abort();
  unmount();
  expect(task.destroy).not.toHaveBeenCalled();
  recognition.abort();
  expect(task.destroy).toHaveBeenCalledTimes(1);
});

it("严格模式下只打开一份有效文档，重渲染不重复读取同一页", async () => {
  const task = documentTask("教材");
  openPdf.mockReturnValue(task);
  pdfPageLayout.mockResolvedValue({ width: 640 });
  const file = new Blob(["PDF"]);
  const { result, rerender, unmount } = renderHook(() => usePdfPage(file, 1), {
    reactStrictMode: true,
  });
  await waitFor(() => expect(result.current).toMatchObject({ width: 640 }));

  rerender();
  expect(openPdf).toHaveBeenCalledTimes(1);
  expect(pdfPageLayout).toHaveBeenCalledTimes(1);
  expect(task.destroy).not.toHaveBeenCalled();
  unmount();
  expect(task.destroy).toHaveBeenCalledTimes(1);
});

it("文字重排保留本书的 PDF 文档，跳过原版文字层，切回时复用同一个 worker", async () => {
  const task = documentTask("图文教材");
  openPdf.mockReturnValue(task);
  pdfPageLayout.mockResolvedValue({ width: 640 });
  const file = new Blob(["PDF"]);
  const { result, rerender, unmount } = renderHook(
    (page: number | undefined) => usePdfPage(file, page),
    { initialProps: 1 },
  );
  await waitFor(() => expect(result.current).toMatchObject({ width: 640 }));
  rerender(undefined);
  expect(result.current).toBeUndefined();
  expect(task.destroy).not.toHaveBeenCalled();
  rerender(3);
  await waitFor(() => expect(result.current).toMatchObject({ width: 640 }));
  expect(openPdf).toHaveBeenCalledTimes(1);
  expect((await task.promise).getPage.mock.calls).toEqual([[1], [3]]);
  unmount();
  expect(task.destroy).toHaveBeenCalledTimes(1);
});
