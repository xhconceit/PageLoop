import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { fullPage } from "../../../data/state/pdf-area";
import { recognizeText } from "../../../shared/documents/ocr/ocr";
import { renderClip } from "../../../shared/documents/pdf/pdf-document";
import { ScannedText } from "./scanned-text";

vi.mock("../../../shared/documents/ocr/ocr", () => ({ recognizeText: vi.fn() }));
vi.mock("../../../shared/documents/pdf/pdf-document", () => ({ renderClip: vi.fn() }));

const read = vi.mocked(recognizeText);
const draw = vi.mocked(renderClip);

beforeEach(() => {
  read.mockReset();
  draw.mockReset().mockResolvedValue(document.createElement("canvas"));
});

it("只识别当前扫描页，调整字号和重新查看复用结果，文件和页码分别隔离", async () => {
  const file = new Blob(["a"]);
  read
    .mockResolvedValueOnce("甲第一页")
    .mockResolvedValueOnce("甲第二页")
    .mockResolvedValueOnce("乙第一页");
  const view = render(<ScannedText file={file} pageNumber={1} size="标准" />, {
    reactStrictMode: true,
  });
  expect(await screen.findByText("甲第一页")).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("仅供参考");
  expect(draw).toHaveBeenCalledExactlyOnceWith(
    { file, pageNumber: 1, area: fullPage },
    "ocr",
    expect.any(AbortSignal),
  );
  expect(read).toHaveBeenCalledExactlyOnceWith(
    expect.any(HTMLCanvasElement),
    expect.any(AbortSignal),
    "page",
  );
  view.rerender(<ScannedText file={file} pageNumber={1} size="特大" />);
  expect(screen.getByText("甲第一页")).toHaveAttribute("data-size", "特大");
  view.rerender(<ScannedText key="a2" file={file} pageNumber={2} size="标准" />);
  expect(await screen.findByText("甲第二页")).toBeVisible();
  view.rerender(<ScannedText key="a1" file={file} pageNumber={1} size="标准" />);
  expect(await screen.findByText("甲第一页")).toBeVisible();
  view.rerender(<ScannedText key="b1" file={new Blob(["b"])} pageNumber={1} size="标准" />);
  expect(await screen.findByText("乙第一页")).toBeVisible();
  expect(draw).toHaveBeenCalledTimes(3);
  expect(read).toHaveBeenCalledTimes(3);
});

it("取消后重新识别，迟到的旧结果既不显示也不覆盖缓存", async () => {
  const props = { file: new Blob(), pageNumber: 3, size: "大" };
  let finish: (text: string) => void = () => {};
  read
    .mockReturnValueOnce(
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
    )
    .mockResolvedValueOnce("重试的结果");
  const view = render(<ScannedText {...props} />);
  await waitFor(() => expect(read).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByRole("button", { name: "取消识别" }));
  expect(read.mock.calls[0]?.[1].aborted).toBe(true);
  expect(screen.getByRole("status")).toHaveTextContent("已取消");
  fireEvent.click(screen.getByRole("button", { name: "重新识别" }));
  expect(await screen.findByText("重试的结果")).toBeVisible();
  await act(async () => finish("过期结果"));
  expect(screen.queryByText("过期结果")).not.toBeInTheDocument();
  view.unmount();
  render(<ScannedText {...props} />);
  expect(await screen.findByText("重试的结果")).toBeVisible();
  expect(read).toHaveBeenCalledTimes(2);
});

it("无文字或识别失败可切回原版，也可重新识别", async () => {
  read
    .mockResolvedValueOnce("")
    .mockRejectedValueOnce(new Error("失败"))
    .mockResolvedValueOnce("正文");
  render(<ScannedText file={new Blob()} pageNumber={1} size="标准" />);
  expect(await screen.findByText(/未识别到文字.*原版/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "重新识别" }));
  expect(await screen.findByText(/识别失败.*原版/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "重新识别" }));
  expect(await screen.findByText("正文")).toBeVisible();
});

it("正文按段重排，中文折行合并而英文折行保留词间距", async () => {
  read.mockResolvedValueOnce("1.2 网络\n网络由节点\n和链路组成。\n\nDefault\nroute");
  render(<ScannedText file={new Blob()} pageNumber={1} size="标准" />);
  expect(await screen.findByText("1.2 网络")).toBeVisible();
  expect(screen.getByText("网络由节点和链路组成。")).toBeVisible();
  expect(screen.getByText("Default route")).toBeVisible();
});

it("切回原版时取消绘制，迟到的画布不启动文字识别", async () => {
  let finish: (canvas: HTMLCanvasElement) => void = () => {};
  draw.mockReturnValueOnce(
    new Promise<HTMLCanvasElement>((resolve) => {
      finish = resolve;
    }),
  );
  const view = render(<ScannedText file={new Blob()} pageNumber={1} size="标准" />);
  await waitFor(() => expect(draw).toHaveBeenCalledOnce());
  view.unmount();
  expect(draw.mock.calls[0]?.[2].aborted).toBe(true);
  await act(async () => finish(document.createElement("canvas")));
  expect(read).not.toHaveBeenCalled();
});
