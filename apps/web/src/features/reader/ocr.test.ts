import { afterEach, describe, expect, it, vi } from "vitest";
import { recognizeText } from "./ocr";

function capture() {
  const canvas = document.createElement("canvas");
  canvas.toBlob = (done) => done(new Blob(["scan"]));
  return canvas;
}

function mockWorker() {
  const task = {
    onmessage: (_event: MessageEvent<unknown>) => {},
    postMessage: vi.fn(),
    terminate: vi.fn(),
  };
  vi.stubGlobal(
    "Worker",
    vi.fn(function create() {
      return task;
    }),
  );
  return task;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("本地文字识别", () => {
  it("去掉中文分词空格并保留小节编号、换行和英文单词间隔", async () => {
    const worker = mockWorker();
    const pending = recognizeText(capture(), new AbortController().signal);
    worker.onmessage(
      new MessageEvent("message", { data: "1.2 路 由 选择 ， 入 门 。\nNext page\n" }),
    );
    await expect(pending).resolves.toBe("1.2 路由选择，入门。\nNext page");
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it("在画布编码期间取消，不再把迟到的图片发送给 worker", async () => {
    const worker = mockWorker();
    const canvas = capture();
    const encode = vi.fn<HTMLCanvasElement["toBlob"]>();
    canvas.toBlob = encode;
    const task = new AbortController();
    const pending = recognizeText(canvas, task.signal);
    task.abort();
    await expect(pending).rejects.toBe(task.signal.reason);
    expect(encode).toHaveBeenCalledOnce();
    encode.mock.calls[0]?.[0](new Blob(["scan"]));
    expect(worker.postMessage).not.toHaveBeenCalled();
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it("取消只终止当前任务，迟到的返回值不影响下一次识别", async () => {
    const first = mockWorker();
    const task = new AbortController();
    const canceled = recognizeText(capture(), task.signal);
    task.abort();
    const second = mockWorker();
    const pending = recognizeText(capture(), new AbortController().signal);
    first.onmessage(new MessageEvent("message", { data: "旧页" }));
    second.onmessage(new MessageEvent("message", { data: "新页" }));
    await expect(canceled).rejects.toBe(task.signal.reason);
    await expect(pending).resolves.toBe("新页");
    expect(first.terminate).toHaveBeenCalledOnce();
    expect(second.terminate).toHaveBeenCalledOnce();
  });

  it("模型或图像加载失败时终止 worker，向调用方报告错误", async () => {
    const worker = mockWorker();
    const pending = recognizeText(capture(), new AbortController().signal, "page");
    worker.onmessage(new MessageEvent("message", { data: null }));
    await expect(pending).rejects.toThrow("识别失败");
    expect(worker.terminate).toHaveBeenCalledOnce();
  });
});
