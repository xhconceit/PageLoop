import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import routingQuiz from "../../../../../examples/路由选择入门.json?raw";
import routingBook from "../../../../../examples/路由选择入门.txt?raw";
import { useImportDraft } from "./use-import-draft";

describe("导入弹窗草稿", () => {
  it("先填入的资料名称在选择教材后仍保留", async () => {
    const { result } = renderHook(useImportDraft);
    act(() => result.current.setName("自学网络"));
    await act(() => result.current.select({ book: new File([routingBook], "路由.txt") }));
    expect(result.current.name).toBe("自学网络");
    expect(result.current.ready).toBe(true);
  });

  it("先选题库时等待教材，更换教材后重新校验，移除不匹配的题库后可以单独导入教材", async () => {
    const { result } = renderHook(useImportDraft);
    await act(() => result.current.select({ quiz: new File([routingQuiz], "习题.json") }));
    expect(result.current.ready).toBe(false);
    await act(() => result.current.select({ book: new File([routingBook], "路由.txt") }));
    expect(result.current.quiz?.questions).toHaveLength(2);
    expect(result.current.ready).toBe(true);

    const excerpt = new File(["1.1 默认路由\n正文"], "节选.txt");
    await act(() => result.current.select({ book: excerpt }));
    expect(result.current.error).toContain("1.2 最长前缀匹配");
    expect(result.current.ready).toBe(false);
    expect(result.current.name).toBe("节选");
    await act(() => result.current.select({ quiz: null }));
    expect(result.current.quiz).toBeNull();
    expect(result.current.error).toBe("");
    expect(result.current.ready).toBe(true);
  });

  it("后选的教材先读取完时，忽略旧文件迟到的错误", async () => {
    const { result } = renderHook(useImportDraft);
    const slow = new File([], "空教材.txt");
    let finish!: (data: ArrayBuffer) => void;
    const deferred = new Promise<ArrayBuffer>((resolve) => {
      finish = resolve;
    });
    vi.spyOn(slow, "arrayBuffer").mockReturnValue(deferred);
    let first!: Promise<void>;
    act(() => {
      first = result.current.select({ book: slow });
    });
    expect(result.current.pending).toBe(true);
    await act(() => result.current.select({ book: new File([routingBook], "路由.txt") }));
    expect(result.current.ready).toBe(true);
    await act(async () => {
      finish(new ArrayBuffer(0));
      await first;
    });
    expect(result.current.name).toBe("路由选择入门");
    expect(result.current.error).toBe("");
    expect(result.current.ready).toBe(true);
  });
});
