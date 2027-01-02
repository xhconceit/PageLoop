import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useRecognition } from "./use-recognition";

function deferredText() {
  let finish: (result: string) => void = () => {};
  let fail: (reason: Error) => void = () => {};
  const pending = new Promise<string>((resolve, reject) => {
    finish = resolve;
    fail = reject;
  });
  return { pending, finish, fail };
}

describe("图片识别生命周期", () => {
  it("取消后可以立即重试，旧错误和返回值不写入当前结果", async () => {
    const first = deferredText();
    const second = deferredText();
    const latest = deferredText();
    const read = vi
      .fn<(signal: AbortSignal) => Promise<string>>()
      .mockReturnValueOnce(first.pending)
      .mockReturnValueOnce(second.pending)
      .mockReturnValueOnce(latest.pending);
    const onText = vi.fn();
    const { result } = renderHook(() => useRecognition(read, onText));
    function start() {
      act(() => {
        void result.current.recognize();
      });
    }
    start();
    expect(result.current.working).toBe(true);
    await act(() => result.current.recognize());
    expect(result.current.status).toBe("cancelled");
    expect(read.mock.calls[0]?.[0].aborted).toBe(true);
    start();
    await act(() => result.current.recognize());
    start();
    await act(async () => second.fail(new Error("上次读取失败")));
    expect(result.current.working).toBe(true);
    await act(async () => latest.finish("新结果"));
    await act(async () => first.finish("旧结果"));
    expect(result.current.status).toBe("success");
    expect(onText).toHaveBeenCalledExactlyOnceWith("新结果");
  });

  it("关闭弹窗后中止任务并丢弃迟到的识别结果", async () => {
    const task = deferredText();
    const read = vi.fn((_signal: AbortSignal) => task.pending);
    const onText = vi.fn();
    const { result, unmount } = renderHook(() => useRecognition(read, onText));
    act(() => {
      void result.current.recognize();
    });
    unmount();
    expect(read.mock.calls[0]?.[0].aborted).toBe(true);
    await act(async () => task.finish("已关闭的结果"));
    expect(onText).not.toHaveBeenCalled();
  });
});
