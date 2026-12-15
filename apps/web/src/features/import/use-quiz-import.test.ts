import { act, renderHook } from "@testing-library/react";
import { assert, beforeEach, describe, expect, it, vi } from "vitest";
import routingQuiz from "../../../../../examples/路由选择入门.json?raw";
import routingBook from "../../../../../examples/路由选择入门.txt?raw";
import { useStorageState } from "../reader/persistence";
import { useReaderStore } from "../reader/reader-store";
import { readBook, readQuiz } from "./prepare-import";
import { useQuizImport } from "./use-quiz-import";

beforeEach(() => {
  useReaderStore.setState(useReaderStore.getInitialState());
  useStorageState.setState(useStorageState.getInitialState());
});

async function importMaterial() {
  const book = await readBook(new File([routingBook], "路由.txt"));
  const quiz = await readQuiz(new File([routingQuiz], "原题库.json"), book);
  useReaderStore.getState().replaceBook(book, { fileName: "路由.txt", quiz });
  const [material] = useReaderStore.getState().materials;
  assert.isDefined(material);
  return material;
}

async function startReplacement(source = routingQuiz) {
  const material = await importMaterial();
  const { result } = renderHook(() => useQuizImport(material, false));
  const file = new File([source], "候选题库.json");
  const bytes = await file.arrayBuffer();
  let finish: (data: ArrayBuffer) => void;
  const pending = new Promise<ArrayBuffer>((resolve) => {
    finish = resolve;
  });
  vi.spyOn(file, "arrayBuffer").mockReturnValue(pending);
  let loading: Promise<void>;
  act(() => {
    loading = result.current.importQuiz(file);
  });
  return {
    result,
    material,
    complete: () =>
      act(async () => {
        finish(bytes);
        await loading;
      }),
  };
}

describe("资料卡更换题库", () => {
  it("重新选择后，先完成的新题库等待确认，旧文件的错误不能取消确认", async () => {
    const material = await importMaterial();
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

  it("读取中新增作答时保留草稿，必须确认后才更换题库", async () => {
    const { result, complete } = await startReplacement();
    useReaderStore.getState().updateDraft(1, "刚刚输入");
    await complete();
    expect(useReaderStore.getState().materials[0]).toMatchObject({
      quiz: { fileName: "原题库.json" },
      practice: { answers: { 1: { draft: "刚刚输入" } } },
    });
    expect(result.current.pending?.fileName).toBe("候选题库.json");
    act(() => result.current.confirmReplacement());
    expect(useReaderStore.getState().materials[0]?.quiz?.fileName).toBe("候选题库.json");
  });

  it.each([
    ["成功", routingQuiz],
    ["失败", "{"],
  ])("原题库已被替换时，迟到的读取%s结果不影响新题库", async (_, source) => {
    const { result, material, complete } = await startReplacement(source);
    const next = await readQuiz(new File([routingQuiz], "最新题库.json"), material.book);
    useReaderStore.getState().replaceQuiz(next, material.id);
    await complete();
    expect(useReaderStore.getState().materials[0]?.quiz).toBe(next);
    expect(result.current.error).toBe("");
    expect(result.current.pending).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it("待确认期间出现新的作答，旧确认不能清空这些内容", async () => {
    const material = await importMaterial();
    useReaderStore.getState().updateDraft(1, "第一版");
    const { result } = renderHook(() => useQuizImport(material, true));
    await act(() => result.current.importQuiz(new File([routingQuiz], "候选题库.json")));
    expect(result.current.pending?.fileName).toBe("候选题库.json");
    useReaderStore.getState().updateDraft(1, "第二版");
    act(() => result.current.confirmReplacement());
    expect(useReaderStore.getState().materials[0]?.practice.answers[1]?.draft).toBe("第二版");
    expect(result.current.pending).toBeNull();
    expect(result.current.error).toContain("请重新选择题库");
  });

  it("关窗使读取失效，取消退出后旧结果不提交且能重新选择", async () => {
    const { result, complete } = await startReplacement();
    act(() => {
      useStorageState.setState({ closing: "pending" });
      useStorageState.setState({ closing: "confirm" });
      useStorageState.setState({ closing: "idle" });
    });
    expect(result.current.loading).toBe(false);
    await complete();
    expect(useReaderStore.getState().materials[0]?.quiz?.fileName).toBe("原题库.json");
    await act(() => result.current.importQuiz(new File([routingQuiz], "重新选择.json")));
    expect(useReaderStore.getState().materials[0]?.quiz?.fileName).toBe("重新选择.json");
  });
});
