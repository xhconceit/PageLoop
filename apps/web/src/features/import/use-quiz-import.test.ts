import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import routingQuiz from "../../../../../examples/路由选择入门.json?raw";
import routingBook from "../../../../../examples/路由选择入门.txt?raw";
import { readBook, readQuiz } from "./prepare-import";
import { useQuizImport } from "./use-quiz-import";

describe("资料卡更换题库", () => {
  it("重新选择后，先完成的新题库等待确认，旧文件的错误不能取消确认", async () => {
    const book = await readBook(new File([routingBook], "路由.txt"));
    const quiz = await readQuiz(new File([routingQuiz], "原题库.json"), book);
    const material = { id: 1, book, quiz };
    const { result } = renderHook(() => useQuizImport(material, true));
    const first = new File([], "旧文件.json");
    let failRead: (cause: Error) => void;
    const reading = new Promise<ArrayBuffer>((_, reject) => {
      failRead = reject;
    });
    vi.spyOn(first, "arrayBuffer").mockReturnValue(reading);
    const second = new File([routingQuiz], "新文件.json");

    await act(async () => {
      const previous = result.current.importQuiz(first);
      await result.current.importQuiz(second);
      failRead(new Error("读取失败"));
      await previous;
    });

    expect(result.current.error).toBe("");
    expect(result.current.loading).toBe(false);
    expect(result.current.pending?.fileName).toBe("新文件.json");
    act(() => result.current.dismiss());
    expect(result.current.pending).toBeNull();
  });
});
