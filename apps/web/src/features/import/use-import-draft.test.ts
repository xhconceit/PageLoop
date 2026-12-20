import { parseBookFile } from "@pageloop/reader";
import { act, renderHook } from "@testing-library/react";
import { assert, describe, expect, it, vi } from "vitest";
import routingQuiz from "../../../../../examples/路由选择入门.json?raw";
import routingBook from "../../../../../examples/路由选择入门.txt?raw";
import { useImportDraft } from "./use-import-draft";

describe("导入弹窗草稿", () => {
  it("关闭弹窗后即使退场动画还未卸载表单，旧教材也不会继续触发题库校验", async () => {
    const { result, rerender } = renderHook((open: boolean) => useImportDraft(open), {
      initialProps: true,
    });
    const book = new File([routingBook], "路由.txt");
    const bytes = await book.arrayBuffer();
    let finish: (data: ArrayBuffer) => void;
    const pending = new Promise<ArrayBuffer>((resolve) => {
      finish = resolve;
    });
    vi.spyOn(book, "arrayBuffer").mockReturnValue(pending);
    const quiz = new File([routingQuiz], "习题.json");
    const read = vi.spyOn(quiz, "arrayBuffer");
    let loading: Promise<void>;
    act(() => {
      loading = result.current.select({ book, quiz });
    });
    rerender(false);

    await act(async () => {
      finish(bytes);
      await loading;
    });
    expect(read).not.toHaveBeenCalled();
    expect(result.current.ready).toBe(false);
  });

  it("关闭弹窗后教材才就绪时，不再读取题库", async () => {
    const { result, unmount } = renderHook(useImportDraft);
    const source = await parseBookFile(new File([routingBook], "路由.txt"));
    const book = { id: 1, name: "路由.txt", materialName: "网络", source };
    const quiz = new File([routingQuiz], "习题.json");
    const read = vi.spyOn(quiz, "arrayBuffer");

    await act(async () => {
      const loading = result.current.select({ book, quiz });
      unmount();
      await loading;
    });
    expect(read).not.toHaveBeenCalled();
  });

  it("教材读取暂时失败后，补选题库会重试教材并按新结果校验", async () => {
    const { result } = renderHook(useImportDraft);
    const book = new File([routingBook], "路由.txt");
    vi.spyOn(book, "arrayBuffer").mockRejectedValueOnce(new Error("文件暂不可用"));
    await act(() => result.current.select({ book }));
    expect(result.current.errorField).toBe("book");

    await act(() => result.current.select({ quiz: new File([routingQuiz], "题库.json") }));
    expect(result.current.error).toBe("");
    expect(result.current.quiz?.questions).toHaveLength(2);
    expect(result.current.ready).toBe(true);
  });

  it("先填入的资料名称在选择教材后仍保留", async () => {
    const { result } = renderHook(useImportDraft);
    act(() => result.current.setName("自学网络"));
    await act(() => result.current.select({ book: new File([routingBook], "路由.txt") }));
    expect(result.current.name).toBe("自学网络");
    expect(result.current.ready).toBe(true);
  });

  it("读取教材期间补选题库只读取一次教材，并用这次结果核对题库", async () => {
    const { result } = renderHook(useImportDraft);
    const book = new File([routingBook], "路由.txt");
    const bytes = await book.arrayBuffer();
    let finish!: (value: ArrayBuffer) => void;
    const pending = new Promise<ArrayBuffer>((resolve) => {
      finish = resolve;
    });
    const read = vi.spyOn(book, "arrayBuffer").mockReturnValue(pending);
    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => {
      first = result.current.select({ book });
    });
    act(() => {
      second = result.current.select({ quiz: new File([routingQuiz], "题库.json") });
    });
    await act(async () => {
      finish(bytes);
      await Promise.all([first, second]);
    });
    expect(read).toHaveBeenCalledTimes(1);
    expect(result.current.quiz?.questions[1]?.section).toBe("1.2 最长前缀匹配");
    expect(result.current.ready).toBe(true);
  });

  it("先选题库时等待教材，换书后保留独立练习，移除格式错误的题库后可单独导入教材", async () => {
    const { result } = renderHook(useImportDraft);
    await act(() => result.current.select({ quiz: new File([routingQuiz], "习题.json") }));
    expect(result.current.ready).toBe(false);
    await act(() => result.current.select({ book: new File([routingBook], "路由.txt") }));
    expect(result.current.quiz?.questions).toHaveLength(2);
    expect(result.current.ready).toBe(true);

    const excerpt = new File(["1.1 默认路由\n正文"], "节选.txt");
    await act(() => result.current.select({ book: excerpt }));
    expect(result.current.ready).toBe(true);
    expect(result.current.quiz?.questions[1]).toMatchObject({
      section: "1.2 最长前缀匹配",
      sectionStartLine: null,
      groupNumber: 2,
    });
    expect(result.current.name).toBe("节选");
    await act(() => result.current.select({ quiz: new File(["{}"], "错误.json") }));
    expect(result.current.error).toContain("questions");
    expect(result.current.errorField).toBe("quiz");
    expect(result.current.ready).toBe(false);
    await act(() => result.current.select({ quiz: null }));
    expect(result.current.quiz).toBeNull();
    expect(result.current.error).toBe("");
    expect(result.current.ready).toBe(true);
  });

  it("原文件失效后仍可复用题库，切换同名教材时按新教材重新定位", async () => {
    const { result } = renderHook(useImportDraft);
    const file = new File([routingQuiz], "习题.json");
    await act(() =>
      result.current.select({ book: new File([routingBook], "路由.txt"), quiz: file }),
    );
    const original = result.current.quiz;
    assert(original?.source);
    expect(original.questions[1]?.sectionStartLine).toBe(7);

    const read = vi.spyOn(file, "arrayBuffer").mockRejectedValue(new Error("文件已删除"));
    const quiz = { id: 1, materialName: "原版", name: original.fileName, source: original.source };
    const compact = new File(["1.1 默认路由\n正文\n1.2 最长前缀匹配\n正文"], "路由.txt");
    const book = {
      id: 2,
      materialName: "精简版",
      name: compact.name,
      source: await parseBookFile(compact),
    };
    await act(() => result.current.select({ book, quiz }));
    expect(result.current.error).toBe("");
    expect(result.current.book).toBe(book.source);
    expect(result.current.quiz?.questions[1]?.sectionStartLine).toBe(3);
    expect(original.questions[1]?.sectionStartLine).toBe(7);
    expect(result.current.ready).toBe(true);

    await act(() => result.current.selectMultiple([new File(["1.1 默认路由\n正文"], "路由.txt")]));
    expect(result.current.error).toBe("");
    expect(result.current.ready).toBe(true);
    expect(result.current.quiz?.questions[1]).toMatchObject({
      section: "1.2 最长前缀匹配",
      sectionStartLine: null,
      groupNumber: 2,
    });
    await act(() => result.current.select({ book }));
    expect(result.current.quiz?.questions[1]?.sectionStartLine).toBe(3);
    expect(result.current.quiz?.source).toBe(routingQuiz);
    expect(read).not.toHaveBeenCalled();
    expect(result.current.ready).toBe(true);
  });

  it("混选两种教材或两份题库时整批拒绝，保留已选文件，重新选择后可继续", async () => {
    const { result } = renderHook(useImportDraft);
    const book = new File([routingBook], "路由.txt");
    const quiz = new File([routingQuiz], "练习.JSON");
    await act(() => result.current.select({ book }));

    await act(() =>
      result.current.selectMultiple([quiz, new File([], "卷一.PDF"), new File([], "卷二.docx")]),
    );
    expect(result.current.error).toContain("一次只能放入一份教材");
    expect(result.current.files).toEqual({ book, quiz: null });
    expect(result.current.ready).toBe(false);

    await act(() =>
      result.current.selectMultiple([new File([], "路由.EpUb"), quiz, new File([], "练习二.json")]),
    );
    expect(result.current.error).toContain("一次只能放入一份题库");
    expect(result.current.files.book).toBe(book);

    await act(() => result.current.selectMultiple([quiz]));
    expect(result.current.quiz?.questions).toHaveLength(2);
    expect(result.current.ready).toBe(true);
  });

  it("文件扩展名不支持时指出文件名，旧教材的读取错误不会覆盖新提示", async () => {
    const { result } = renderHook(useImportDraft);
    let first!: Promise<void>;
    act(() => {
      first = result.current.select({ book: new File([], "空教材.txt") });
      result.current.selectMultiple([new File([], "教材.pdf.zip")]);
    });
    const error = result.current.error;
    await act(() => first);
    expect(result.current.error).toBe(error);
    expect(result.current.error).toContain("教材.pdf.zip");
    expect(result.current.pending).toBe(false);
  });

  it("后选的教材先读取完时，忽略旧文件迟到的错误", async () => {
    const { result } = renderHook(useImportDraft);
    const slow = new File(["无标题"], "旧教材.txt");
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
