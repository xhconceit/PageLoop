import { parseBookFile } from "@pageloop/reader";
import { act, renderHook } from "@testing-library/react";
import { assert, beforeEach, describe, expect, it, vi } from "vitest";
import routingQuiz from "../../../../../examples/路由选择入门.json?raw";
import routingBook from "../../../../../examples/路由选择入门.txt?raw";
import { browserEntry } from "../../data/persistence/lazy-material";
import { useStorageState } from "../../data/persistence/persistence";
import * as materials from "../../data/state/material";
import { useStudyStore } from "../../data/state/study-store";
import { readQuiz } from "../../shared/materials/read-quiz";
import { useQuizImport } from "./use-quiz-import";

beforeEach(() => {
  useStudyStore.setState(useStudyStore.getInitialState());
  useStorageState.setState(useStorageState.getInitialState());
});

async function importMaterial() {
  const book = await parseBookFile(new File([routingBook], "路由.txt"));
  const quiz = await readQuiz(new File([routingQuiz], "原题库.json"), book);
  useStudyStore.getState().replaceBook(book, { fileName: "路由.txt", quiz });
  const [material] = useStudyStore.getState().materials;
  assert(material?.book);
  return material;
}

async function closedMaterial() {
  const material = await importMaterial();
  useStudyStore.getState().updateDraft(1, "原作答");
  const current = useStudyStore.getState().materials[0];
  assert(current?.book);
  const entry = browserEntry(current);
  assert(!entry.book);
  useStudyStore.setState({ materials: [entry] });
  return { entry, ...renderHook(() => useQuizImport(material.id, true)) };
}

async function startReplacement(source = routingQuiz) {
  const material = await importMaterial();
  const { result } = renderHook(() => useQuizImport(material.id, false));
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
  it("未打开的资料更换同名题库，确认时复用核对结果", async ({ onTestFinished }) => {
    const { result } = await closedMaterial();
    const compare = vi.spyOn(materials, "sameQuiz");
    onTestFinished(() => {
      compare.mockRestore();
    });
    const changed = routingQuiz.replace("选择 /24，因为它的匹配前缀更长。", "新参考答案");
    await act(() => result.current.importQuiz(new File([changed], "原题库.json")));
    expect(result.current.pending?.fileName).toBe("原题库.json");
    expect(compare).toHaveBeenCalledTimes(1);
    act(() => result.current.confirmReplacement());
    expect(compare).toHaveBeenCalledTimes(1);
    expect(useStudyStore.getState().materials[0]).toMatchObject({
      quiz: { source: changed },
      practice: { answers: {} },
    });
  });

  it("未打开的资料核对失败、选择相同题库和取消确认都不改动清单", async ({ onTestFinished }) => {
    const { entry, result } = await closedMaterial();
    const changed = vi.fn();
    onTestFinished(useStudyStore.subscribe(changed));
    await act(() => result.current.importQuiz(new File(["{"], "错误.json")));
    expect(result.current.error).toBeTruthy();
    expect(changed).not.toHaveBeenCalled();
    await act(() => result.current.importQuiz(new File([routingQuiz], "原题库.json")));
    expect(result.current.pending).toBeNull();
    expect(result.current.error).toBe("");
    await act(() => result.current.importQuiz(new File([routingQuiz], "候选题库.json")));
    expect(result.current.pending).toMatchObject({ previousFileName: "原题库.json", drafts: 1 });
    expect(entry.practice.answers[1]?.draft).toBe("原作答");
    expect(entry.loaded()).toBeUndefined();
    act(() => result.current.dismiss());
    expect(useStudyStore.getState().materials[0]).toBe(entry);
    expect(changed).not.toHaveBeenCalled();
  });

  it("确认后一次提交新题库和空作答，保留原教材的阅读记录", async ({ onTestFinished }) => {
    const { entry, result } = await closedMaterial();
    const changed = vi.fn();
    onTestFinished(useStudyStore.subscribe(changed));
    await act(() => result.current.importQuiz(new File([routingQuiz], "候选题库.json")));
    expect(result.current.pending).not.toBeNull();
    expect(changed).not.toHaveBeenCalled();
    act(() => result.current.confirmReplacement());
    expect(changed).toHaveBeenCalledTimes(1);
    expect(useStudyStore.getState().materials[0]).toMatchObject({
      id: entry.id,
      selectedSectionIndex: entry.selectedSectionIndex,
      quiz: { fileName: "候选题库.json" },
      practice: { answers: {} },
    });
  });

  it("确认期间重读资料库，同编号的新条目不能被旧确认覆盖", async () => {
    const { entry, result } = await closedMaterial();
    await act(() => result.current.importQuiz(new File([routingQuiz], "候选题库.json")));
    expect(result.current.pending).not.toBeNull();
    const other = { ...entry };
    useStudyStore
      .getState()
      .restoreLibrary({ materials: [other], nextMaterialId: 2, lastRemovedId: null });
    act(() => result.current.confirmReplacement());
    expect(useStudyStore.getState().materials[0]).toBe(other);
    expect(result.current.error).toContain("请重新选择题库");
  });

  it("取消后旧确认失效，也不能替下一次选择提交", async () => {
    const { entry, result } = await closedMaterial();
    await act(() => result.current.importQuiz(new File([routingQuiz], "第一次.json")));
    const confirm = result.current.confirmReplacement;
    act(() => result.current.dismiss());
    act(confirm);
    expect(useStudyStore.getState().materials[0]).toBe(entry);
    await act(() => result.current.importQuiz(new File([routingQuiz], "第二次.json")));
    act(confirm);
    expect(useStudyStore.getState().materials[0]).toBe(entry);
    expect(result.current.pending).not.toBeNull();
    act(() => result.current.confirmReplacement());
    expect(useStudyStore.getState().materials[0]?.quiz?.fileName).toBe("第二次.json");
  });

  it("参考答案变化时确认清空作答，取消后保留原题库和草稿", async ({ onTestFinished }) => {
    await importMaterial();
    useStudyStore.getState().updateDraft(1, "已填的答案");
    const [current] = useStudyStore.getState().materials;
    assert.isDefined(current);
    const { result } = renderHook(() => useQuizImport(current.id, true));
    const changed = routingQuiz.replace("选择 /24，因为它的匹配前缀更长。", "选 /16。");
    await act(() => result.current.importQuiz(new File([changed], "原题库.json")));
    expect(result.current.pending?.fileName).toBe("原题库.json");
    act(() => result.current.dismiss());
    expect(useStudyStore.getState().materials[0]).toBe(current);
    const compare = vi.spyOn(materials, "sameQuiz");
    onTestFinished(() => {
      compare.mockRestore();
    });
    await act(() => result.current.importQuiz(new File([changed], "原题库.json")));
    useStudyStore.getState().saveNote(null, "新笔记");
    act(() => result.current.confirmReplacement());
    expect(compare).toHaveBeenCalledTimes(1);
    expect(useStudyStore.getState().materials[0]?.quiz).toMatchObject({ source: changed });
    expect(useStudyStore.getState().materials[0]?.notes[0]?.content).toBe("新笔记");
  });

  it("重新选择后，先完成的新题库等待确认，旧文件的错误不能取消确认", async () => {
    const material = await importMaterial();
    const { result } = renderHook(() => useQuizImport(material.id, true));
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
    useStudyStore.getState().updateDraft(1, "刚刚输入");
    await complete();
    expect(useStudyStore.getState().materials[0]).toMatchObject({
      quiz: { fileName: "原题库.json" },
      practice: { answers: { 1: { draft: "刚刚输入" } } },
    });
    expect(result.current.pending?.fileName).toBe("候选题库.json");
    act(() => result.current.confirmReplacement());
    expect(useStudyStore.getState().materials[0]?.quiz?.fileName).toBe("候选题库.json");
  });

  it.each([
    ["成功", routingQuiz],
    ["失败", "{"],
  ])("原题库已被替换时，迟到的读取%s结果不影响新题库", async (_, source) => {
    const { result, material, complete } = await startReplacement(source);
    const next = await readQuiz(new File([routingQuiz], "最新题库.json"), material.book);
    useStudyStore.getState().replaceQuiz(next, material.id);
    await complete();
    expect(useStudyStore.getState().materials[0]?.quiz).toBe(next);
    expect(result.current.error).toBe("");
    expect(result.current.pending).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it("待确认期间出现新的作答，旧确认不能清空这些内容", async () => {
    const material = await importMaterial();
    useStudyStore.getState().updateDraft(1, "第一版");
    const { result } = renderHook(() => useQuizImport(material.id, true));
    await act(() => result.current.importQuiz(new File([routingQuiz], "候选题库.json")));
    expect(result.current.pending?.fileName).toBe("候选题库.json");
    useStudyStore.getState().updateDraft(1, "第二版");
    act(() => result.current.confirmReplacement());
    expect(useStudyStore.getState().materials[0]?.practice.answers[1]?.draft).toBe("第二版");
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
    expect(useStudyStore.getState().materials[0]?.quiz?.fileName).toBe("原题库.json");
    await act(() => result.current.importQuiz(new File([routingQuiz], "重新选择.json")));
    expect(useStudyStore.getState().materials[0]?.quiz?.fileName).toBe("重新选择.json");
  });
});
