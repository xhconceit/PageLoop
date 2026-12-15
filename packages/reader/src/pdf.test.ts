import { describe, expect, it, vi } from "vitest";
import { openPdf, parsePdf, pdfPageLayout } from "./pdf";

const documentTask = vi.hoisted(() => vi.fn());
vi.mock("pdfjs-dist", () => ({ GlobalWorkerOptions: {}, getDocument: documentTask }));

function samplePage() {
  const page = {
    getViewport: () => ({ width: 600, height: 400 }),
    getTextContent: vi.fn().mockResolvedValue({ items: [] }),
    getOperatorList: vi.fn().mockResolvedValue({}),
    cleanup: vi.fn(),
  };
  const pdf = {
    numPages: 1,
    getMetadata: async () => null,
    getPage: vi.fn().mockResolvedValue(page),
  };
  const destroy = vi.fn();
  documentTask.mockReturnValue({ promise: Promise.resolve(pdf), destroy });
  return { pdf, page, destroy };
}

describe("PDF 文字层和原页", () => {
  it("无文字层的页面按原页码建立目录，正文留空", async () => {
    const { page, destroy } = samplePage();
    const book = await parsePdf(new ArrayBuffer(1), "扫描件");
    expect(book.sections).toEqual([
      { title: "第 1 页", aliases: ["第 1 页"], body: "", startLine: 1 },
    ]);
    expect(page.getOperatorList).not.toHaveBeenCalled();
    expect(page.cleanup).toHaveBeenCalledTimes(1);
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it("仅文字提取失败时仍可导入和加载原页，保留后续页的文字和编号", async () => {
    const { pdf, page } = samplePage();
    pdf.numPages = 2;
    page.getTextContent.mockRejectedValue(new Error("无法提取文字"));
    pdf.getPage.mockResolvedValueOnce(page).mockResolvedValueOnce({
      ...page,
      getTextContent: async () => ({ items: [{ str: "1.2 图例", hasEOL: true }, { str: "正文" }] }),
    });
    const book = await parsePdf(new ArrayBuffer(1), "混合版");
    expect(book.sections).toMatchObject([
      { title: "第 1 页", body: "", startLine: 1 },
      { title: "1.2 图例", aliases: ["第 2 页"], body: "1.2 图例\n正文", startLine: 2 },
    ]);
    const task = openPdf(new ArrayBuffer(1));
    const original = await (await task.promise).getPage(1);
    const layout = await pdfPageLayout(original);
    expect(layout.page).toBe(original);
    expect(layout).toMatchObject({ width: 600, height: 400, runs: [] });
    await task.destroy();
  });

  it("原页也无法解码时停止导入并释放页面", async () => {
    const { page, destroy } = samplePage();
    page.getTextContent.mockRejectedValue(new Error("无法提取文字"));
    page.getOperatorList.mockRejectedValue(new Error("无法解码页面"));
    await expect(parsePdf(new ArrayBuffer(1), "错误")).rejects.toThrow("无法读取这份 PDF");
    expect(page.cleanup).toHaveBeenCalledTimes(1);
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it("无页文档仍须拒绝", async () => {
    const { pdf } = samplePage();
    pdf.numPages = 0;
    await expect(parsePdf(new ArrayBuffer(1), "缺页")).rejects.toThrow(/PDF.*页/);
  });

  it("密码错误不会当成扫描版", async () => {
    const cause = Object.assign(new Error("需要密码"), { name: "PasswordException" });
    documentTask.mockReturnValue({ promise: Promise.reject(cause), destroy: vi.fn() });
    await expect(parsePdf(new ArrayBuffer(1), "加密")).rejects.toThrow(/需要密码/);
  });

  it("最后一页提取期间取消时不返回部分结果", async () => {
    const controller = new AbortController();
    const reason = new Error("取消课程");
    const { page, destroy } = samplePage();
    page.getTextContent.mockImplementation(async () => {
      controller.abort(reason);
      return { items: [{ str: "1.1 引言" }] };
    });
    await expect(parsePdf(new ArrayBuffer(1), "扫描件", controller.signal)).rejects.toBe(reason);
    expect(destroy).toHaveBeenCalledTimes(1);
  });
});
