import { render, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PdfPage } from "./pdf-page";
import { usePdfPage } from "./use-pdf-page";

vi.mock("@pageloop/reader/pdf", () => ({
  openPdf: () => ({
    promise: Promise.resolve({ getPage: async () => ({ pageNumber: 1 }) }),
    destroy: async () => {},
  }),
  pdfPageLayout: async () => ({
    width: 640,
    height: 800,
    runs: [],
    page: {
      pageNumber: 1,
      cleanup() {},
      getViewport: () => ({ width: 640, height: 800 }),
      render() {
        throw new Error("无法启动绘制任务");
      },
    },
  }),
}));

afterEach(() => {
  vi.restoreAllMocks();
});

it("PDF 在返回绘制任务前同步报错时，通知调用方回退到正文", async () => {
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(640);
  const file = new Blob(["PDF"]);
  const { result } = renderHook(() => usePdfPage(file, 1));
  await waitFor(() => expect(result.current).toMatchObject({ width: 640 }));
  const layout = result.current;
  if (typeof layout !== "object") {
    throw new Error("未加载到 PDF 页面");
  }
  const fallback = vi.fn();
  expect(() =>
    render(
      <PdfPage layout={layout} zoom={1} margin={null} onError={fallback}>
        文字层
      </PdfPage>,
    ),
  ).not.toThrow();
  await waitFor(() => expect(fallback).toHaveBeenCalledTimes(1));
});
