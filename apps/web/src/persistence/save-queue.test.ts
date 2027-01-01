import { webcrypto } from "node:crypto";
import { parseBookFile } from "@pageloop/reader";
import { type LibraryStorage, RevisionConflict, type SaveRequest } from "@pageloop/storage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useStudyStore } from "../state/study-store";
import { readSnapshot } from "./library-snapshot";
import { createPersistence } from "./persistence";
import { createSaveQueue } from "./save-queue";

const text = "1.1 路由\n第一段\n1.2 交换\n第二段";
const generation = "491b45c6-3d01-44b0-8cd8-6cae24b1ea6f";
const record = {
  id: 2,
  materialName: "网络",
  book: { fileName: "网络.txt", digest: "a".repeat(64) },
  quiz: null,
  progress: {
    selectedSectionIndex: 0,
    practice: { pages: {}, answers: {} },
    notes: [],
    marks: {},
  },
};

function mockStorage() {
  return {
    load: vi.fn<LibraryStorage["load"]>().mockResolvedValue({
      version: 1,
      generation,
      revision: 7,
      nextMaterialId: 4,
      materials: [record, { ...record, id: 3 }],
    }),
    readAsset: vi
      .fn<LibraryStorage["readAsset"]>()
      .mockResolvedValue(new TextEncoder().encode(text)),
    save: vi.fn(async (request: SaveRequest) => request.expectedRevision + 1),
    ready: vi.fn<LibraryStorage["ready"]>().mockResolvedValue(undefined),
    reload: vi.fn<LibraryStorage["reload"]>().mockResolvedValue(undefined),
    close: vi.fn<LibraryStorage["close"]>().mockResolvedValue(undefined),
  };
}

async function createWriter() {
  const storage = mockStorage();
  const saved = await readSnapshot(storage);
  const report = vi.fn();
  const queue = createSaveQueue(storage, saved, report);
  useStudyStore.getState().restoreLibrary(saved.state);
  const stop = useStudyStore.subscribe(queue.enqueue);
  stops.push(stop, queue.dispose);
  return { storage, queue, report, actions: useStudyStore.getState() };
}

const stops: Array<() => void> = [];
beforeEach(() => {
  vi.stubGlobal("crypto", webcrypto);
  useStudyStore.setState(useStudyStore.getInitialState());
});

afterEach(() => {
  for (const stop of stops.splice(0)) {
    stop();
  }
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("学习记录保存队列", () => {
  it("两份同名教材各自记录节内位置，未确认的笔记不进队列", async () => {
    const { storage, actions, queue } = await createWriter();
    const first = { top: 125000, left: 0 };
    const second = { top: 820000, left: 0 };
    actions.setNoteDraft(2, 0, null, "未确认的笔记");
    expect(queue.hasChanges()).toBe(false);
    actions.rememberPosition(2, 0, first);
    actions.openMaterial(3);
    actions.rememberPosition(3, 0, second);
    actions.rememberPosition(2, 0, second);
    actions.rememberPosition(3, 1, first);
    await queue.flush();
    expect(storage.save).toHaveBeenCalledTimes(1);
    expect(storage.save.mock.calls[0]?.[0]).toMatchObject({
      order: [3, 2],
      assets: [],
      upserts: [
        { id: 3, progress: { readingPosition: second, notes: [] } },
        { id: 2, progress: { readingPosition: first, notes: [] } },
      ],
    });
    actions.rememberPosition(3, 0, second);
    expect(queue.hasChanges()).toBe(false);
    actions.rememberPosition(3, 0, { top: 0, left: 0 });
    await queue.flush();
    expect(storage.save.mock.calls[1]?.[0]).not.toHaveProperty("order");
    expect(storage.save.mock.calls[1]?.[0].upserts[0]?.progress).toEqual(record.progress);
    expect(useStudyStore.getState().noteDrafts[2]?.[0]?.content).toBe("未确认的笔记");
    actions.removeMaterial(2);
    expect(useStudyStore.getState().noteDrafts).toEqual({});
  });

  it("部分清单不能隐式移除教材，补回完整清单后可以继续保存", async () => {
    const { storage, queue, actions } = await createWriter();
    const full = actions.materials;
    useStudyStore.setState({ materials: full.slice(0, 1) });
    await expect(queue.flush()).rejects.toThrow("清单");
    expect(storage.save).not.toHaveBeenCalled();
    useStudyStore.setState({ materials: full });
    actions.selectSection(1);
    await queue.flush();
    expect(storage.save).toHaveBeenCalledTimes(1);
    expect(storage.save.mock.calls[0]?.[0]).toMatchObject({
      expectedRevision: 7,
      removedIds: [],
    });
  });

  it("只切换最近教材时单独提交顺序，下一次进度更新不重复发送", async () => {
    const { storage, queue, actions } = await createWriter();
    actions.openMaterial(3);
    await queue.flush();
    expect(storage.save.mock.calls[0]?.[0]).toMatchObject({
      order: [3, 2],
      removedIds: [],
      upserts: [],
      assets: [],
    });
    actions.selectSection(1);
    await queue.flush();
    const next = storage.save.mock.calls[1]?.[0];
    expect(next).not.toHaveProperty("order");
    expect(next?.upserts).toMatchObject([{ id: 3, progress: { selectedSectionIndex: 1 } }]);
  });

  it("尚未保存就移除的资料只推进编号，不发送清单", async () => {
    const { storage, queue, actions } = await createWriter();
    const book = await parseBookFile(new File([text], "新书.txt"));
    actions.replaceBook(book, { fileName: "新书.txt" });
    actions.removeMaterial(4);
    await queue.flush();
    const request = storage.save.mock.calls[0]?.[0];
    expect(request).not.toHaveProperty("order");
    expect(request).toMatchObject({ nextMaterialId: 5, removedIds: [], assets: [], upserts: [] });
  });

  it("同批移除多本时只提交已入库的编号，丢失回执重试不会误删新书", async () => {
    const { storage, queue, actions } = await createWriter();
    const book = await parseBookFile(new File([text], "新书.txt"));
    actions.replaceBook(book, { fileName: "新书.txt" });
    actions.removeMaterial(4);
    actions.removeMaterial(2);
    actions.removeMaterial(3);
    storage.save.mockRejectedValueOnce("回执丢失");
    await expect(queue.flush()).rejects.toBe("回执丢失");
    expect(storage.save.mock.calls[0]?.[0]).toMatchObject({
      order: [],
      removedIds: [2, 3],
      nextMaterialId: 5,
      assets: [],
      upserts: [],
    });
    actions.replaceBook(book, { fileName: "新书.txt" });
    await queue.flush();
    expect(storage.save.mock.calls[1]?.[0]).toEqual(storage.save.mock.calls[0]?.[0]);
    expect(storage.save.mock.calls[2]?.[0]).toMatchObject({
      order: [5],
      removedIds: [],
      nextMaterialId: 6,
      upserts: [{ id: 5 }],
    });
  });

  it("恢复只读一次共享原件，不空写，相同编辑和临时视图不追加提交", async () => {
    const { storage, actions, queue } = await createWriter();
    expect(storage.readAsset).toHaveBeenCalledTimes(1);
    useStudyStore.setState({ practiceReturn: { selectedSectionIndex: 1 } });
    await queue.flush();
    expect(storage.save).not.toHaveBeenCalled();
    actions.saveNote(null, "记录");
    await queue.flush();
    actions.saveNote(null, "记录");
    await queue.flush();
    expect(storage.save).toHaveBeenCalledTimes(1);
    expect(storage.save.mock.calls[0]?.[0].assets).toEqual([]);
  });

  it("连续编辑合并，切书和删除发生在保存期间时以回执版本继续写，最后才显示成功", async () => {
    const { storage, queue, report, actions } = await createWriter();
    let finish: (revision: number) => void = () => {
      throw new Error("首笔未开始");
    };
    storage.save.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    actions.saveNote(null, "草稿");
    actions.saveNote(null, "第一本");
    const saving = queue.flush();
    await vi.waitFor(() => expect(storage.save).toHaveBeenCalledTimes(1));
    const first = storage.save.mock.calls[0]?.[0];
    expect(first).not.toHaveProperty("order");
    expect(first).toMatchObject({
      generation,
      expectedRevision: 7,
      assets: [],
      upserts: [{ id: 2, progress: { notes: [{ content: "第一本" }] } }],
    });
    actions.openMaterial(3);
    actions.selectSection(1);
    actions.saveNote(null, "第二本");
    actions.removeMaterial(2);
    expect(queue.flush()).toBe(saving);
    expect(storage.save).toHaveBeenCalledTimes(1);
    expect(report).not.toHaveBeenCalledWith({ phase: "saved" });
    finish(8);
    await saving;
    expect(report.mock.calls).toEqual([[{ phase: "saving" }], [{ phase: "saved" }]]);
    expect(storage.save).toHaveBeenCalledTimes(2);
    expect(storage.save.mock.calls[1]?.[0]).toMatchObject({
      generation,
      expectedRevision: 8,
      order: [3],
      removedIds: [2],
      assets: [],
      upserts: [{ id: 3, progress: { selectedSectionIndex: 1, notes: [{ content: "第二本" }] } }],
    });
    expect(report).toHaveBeenLastCalledWith({ phase: "saved" });
  });

  it("复用已确认的教材并移除原资料时，新编号沿用摘要且不重读原件", async () => {
    const { storage, queue, actions } = await createWriter();
    const book = actions.materials[0]?.book;
    if (!book?.originalFile) {
      throw new Error("缺少教材原件");
    }
    const read = vi.spyOn(book.originalFile, "arrayBuffer");
    actions.replaceBook(book, { fileName: record.book.fileName });
    actions.removeMaterial(2);
    actions.removeMaterial(3);
    await queue.flush();
    expect(read).not.toHaveBeenCalled();
    expect(storage.save.mock.calls[0]?.[0]).toMatchObject({
      order: [4],
      removedIds: [2, 3],
      upserts: [{ id: 4, book: record.book }],
      assets: [],
    });
  });

  it("重新选择同名但内容不同的教材时上传新原件", async () => {
    const { storage, queue, actions } = await createWriter();
    const file = new File(["1.1 新编教材\n另一段正文"], record.book.fileName);
    actions.replaceBook(await parseBookFile(file), { fileName: file.name });
    await queue.flush();
    const request = storage.save.mock.calls[0]?.[0];
    expect(request?.assets).toHaveLength(1);
    expect(request?.assets[0]?.digest).not.toBe(record.book.digest);
    expect(request?.upserts[0]?.book.digest).toBe(request?.assets[0]?.digest);
  });

  it("定时合并两次导入，同名同内容的教材只有一份上传字节，资料编号互相独立", async () => {
    const { storage, queue, actions } = await createWriter();
    const book = await parseBookFile(new File([text], "教材.txt"));
    vi.useFakeTimers();
    actions.replaceBook(book, { fileName: "教材.txt" });
    actions.replaceBook(book, { fileName: "教材.txt" });
    await vi.advanceTimersByTimeAsync(249);
    expect(storage.save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await queue.flush();
    expect(storage.save).toHaveBeenCalledTimes(1);
    const request = storage.save.mock.calls[0]?.[0];
    expect(request?.assets).toHaveLength(1);
    expect(request?.order).toEqual([5, 4, 2, 3]);
    expect(request?.nextMaterialId).toBe(6);
    expect(request?.requestId).toMatch(/^7:/);
    expect(request?.upserts).toMatchObject([{ id: 5 }, { id: 4 }]);
  });

  it("回执丢失期间的后续编辑不会改写重试内容，也不会触发无限自动重试", async () => {
    const { storage, actions, queue } = await createWriter();
    vi.useFakeTimers();
    storage.save.mockRejectedValueOnce(new Error("回执丢失"));
    actions.selectSection(1);
    await expect(queue.flush()).rejects.toThrow("回执丢失");
    expect(storage.save.mock.calls[0]?.[0]).not.toHaveProperty("order");
    actions.selectSection(0);
    await vi.runAllTimersAsync();
    expect(storage.save).toHaveBeenCalledTimes(1);
    await queue.flush();
    expect(storage.save).toHaveBeenCalledTimes(3);
    expect(storage.save.mock.calls[1]?.[0]).toEqual(storage.save.mock.calls[0]?.[0]);
    expect(storage.save.mock.calls[2]?.[0]).toMatchObject({
      expectedRevision: 8,
      upserts: [{ id: 2, progress: { selectedSectionIndex: 0 } }],
    });
    expect(storage.save.mock.calls[2]?.[0].requestId).not.toEqual(
      storage.save.mock.calls[0]?.[0].requestId,
    );
  });

  it("其他窗口先提交后停止写入，不会换用新版本强制覆盖", async () => {
    const { storage, queue, actions, report } = await createWriter();
    storage.save.mockRejectedValueOnce(new RevisionConflict());
    actions.selectSection(1);
    await expect(queue.flush()).rejects.toBeInstanceOf(RevisionConflict);
    actions.saveNote(null, "未保存的内容");
    await expect(queue.flush()).rejects.toBeInstanceOf(RevisionConflict);
    expect(storage.save).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ phase: "conflict" }));
    expect(useStudyStore.getState().materials[0]?.notes[0]?.content).toBe("未保存的内容");
  });
});

describe("桌面读写生命周期", () => {
  it("宿主就绪前不保存旧回调的写入，失败重试只建立一个保存队列", async () => {
    const storage = mockStorage();
    let fail: (cause: Error) => void = () => {
      throw new Error("尚未就绪确认");
    };
    storage.ready.mockReturnValueOnce(
      new Promise((_, reject) => {
        fail = reject;
      }),
    );
    const session = createPersistence(storage, useStudyStore);
    stops.push(session.start());
    await vi.waitFor(() => expect(storage.ready).toHaveBeenCalledTimes(1));
    useStudyStore.setState({ nextMaterialId: 998, lastRemovedId: 2 });
    const beforeReceipt = useStudyStore.getState();
    expect(session.useStatus.getState().status).toEqual({ phase: "loading" });
    expect(storage.save).not.toHaveBeenCalled();
    fail(new Error("就绪确认失败"));
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("load-error"));
    expect(useStudyStore.getState()).toBe(beforeReceipt);
    session.retry();
    session.retry();
    await vi.waitFor(() =>
      expect(session.useStatus.getState().status).toEqual({
        phase: "ready",
      }),
    );
    expect(storage.load).toHaveBeenCalledTimes(2);
    expect(storage.ready).toHaveBeenCalledTimes(2);
    expect(storage.save).not.toHaveBeenCalled();
    expect(useStudyStore.getState().nextMaterialId).toBe(4);
    expect(useStudyStore.getState().lastRemovedId).toBeNull();
    useStudyStore.getState().saveNote(null, "重开后的学习记录");
    await session.close(false);
    expect(storage.save).toHaveBeenCalledTimes(1);
    expect(storage.save.mock.calls[0]?.[0]).toMatchObject({
      generation,
      expectedRevision: 7,
      nextMaterialId: 4,
    });
  });

  it("未确认的笔记阻止直接刷新，取消草稿后解除保护", async () => {
    const storage = mockStorage();
    const session = createPersistence(storage, useStudyStore);
    stops.push(session.start());
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("ready"));
    const actions = useStudyStore.getState();
    actions.setNoteDraft(2, 0, null, "尚未确认");
    const reload = () => window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    expect(reload()).toBe(false);
    actions.setNoteDraft(2, 0, null, null);
    expect(reload()).toBe(true);
    expect(storage.save).not.toHaveBeenCalled();
  });

  it("桌面刷新必须等最后一笔成功，失败后留在原页面并用同一请求重试", async () => {
    const storage = mockStorage();
    const session = createPersistence(storage, useStudyStore);
    stops.push(session.start());
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("ready"));
    storage.save.mockRejectedValueOnce("资料库正忙");
    useStudyStore.getState().saveNote(null, "刷新前刚刚确认");
    window.dispatchEvent(new Event("pageloop-reload"));
    window.dispatchEvent(new Event("pageloop-reload"));
    expect(session.useStatus.getState().closing).toBe("pending");
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("save-error"));
    expect(session.useStatus.getState().closing).toBe("idle");
    expect(storage.reload).not.toHaveBeenCalled();
    expect(storage.save).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event("pageloop-reload"));
    await vi.waitFor(() => expect(storage.reload).toHaveBeenCalledTimes(1));
    expect(storage.save.mock.calls[1]?.[0]).toEqual(storage.save.mock.calls[0]?.[0]);
    expect(storage.close).not.toHaveBeenCalled();
  });

  it("关窗等待回执时仍保护未保存更改，重复关窗不能越过在途保存", async () => {
    const storage = mockStorage();
    const session = createPersistence(storage, useStudyStore);
    stops.push(session.start());
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("ready"));
    let finish: (version: number) => void = () => {
      throw new Error("未开始等待回执");
    };
    const response = new Promise<number>((resolve) => {
      finish = resolve;
    });
    storage.save.mockReturnValueOnce(response);
    useStudyStore.getState().selectSection(1);
    const closing = session.close(false);
    await vi.waitFor(() => expect(storage.save).toHaveBeenCalledTimes(1));
    window.dispatchEvent(new Event("pageloop-close"));
    const reload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(reload);
    expect(reload.defaultPrevented).toBe(true);
    expect(storage.close).not.toHaveBeenCalled();
    finish(8);
    await closing;
    expect(storage.close).toHaveBeenCalledTimes(1);
  });

  it("保存回执到达后、真正通知退出前的新变更也必须写入", async () => {
    const storage = mockStorage();
    const session = createPersistence(storage, useStudyStore);
    stops.push(session.start());
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("ready"));
    const actions = useStudyStore.getState();
    actions.selectSection(1);
    const stop = session.useStatus.subscribe(({ status }) => {
      if (status.phase === "saved") {
        stop();
        actions.saveNote(null, "刚确认的笔记");
      }
    });
    await session.close(false);
    expect(storage.close).toHaveBeenCalledTimes(1);
    expect(storage.save).toHaveBeenCalledTimes(2);
    expect(storage.save.mock.calls[1]?.[0]).toMatchObject({
      expectedRevision: 8,
      upserts: [{ id: 2, progress: { notes: [{ content: "刚确认的笔记" }] } }],
    });
    expect(storage.save).toHaveBeenCalledBefore(storage.close);
  });

  it("恢复失败不覆盖内存或磁盘，重新读取成功后只订阅一次，退出前保存最后一笔", async () => {
    const storage = mockStorage();
    storage.readAsset.mockRejectedValueOnce(new Error("文件损坏"));
    const book = await parseBookFile(new File([text], "原教材.txt"));
    useStudyStore.getState().replaceBook(book);
    useStudyStore.getState().setNoteDraft(1, 0, null, "当前窗口的草稿");
    useStudyStore.setState({ practiceReturn: { selectedSectionIndex: 1 } });
    const before = useStudyStore.getState();
    const session = createPersistence(storage, useStudyStore);
    stops.push(session.start());
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("load-error"));
    expect(useStudyStore.getState()).toBe(before);
    expect(storage.ready).not.toHaveBeenCalled();
    expect(storage.save).not.toHaveBeenCalled();
    session.retry();
    session.retry();
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("ready"));
    expect(storage.load).toHaveBeenCalledTimes(2);
    expect(useStudyStore.getState().materials.map((item) => item.id)).toEqual([2, 3]);
    expect(useStudyStore.getState().noteDrafts).toEqual({});
    expect(useStudyStore.getState().practiceReturn).toBeNull();
    expect(storage.save).not.toHaveBeenCalled();
    useStudyStore.getState().saveNote(null, "退出前的记录");
    const closing = session.close(false);
    expect(storage.close).not.toHaveBeenCalled();
    await closing;
    expect(storage.save).toHaveBeenCalledTimes(1);
    expect(storage.close).toHaveBeenCalledTimes(1);
    expect(storage.save.mock.calls[0]?.[0].upserts[0]?.progress).toMatchObject({
      notes: [{ content: "退出前的记录" }],
    });
  });

  it("关闭时写入失败，取消退出仍可继续编辑并重试", async () => {
    const storage = mockStorage();
    const session = createPersistence(storage, useStudyStore);
    stops.push(session.start());
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("ready"));
    storage.save.mockRejectedValueOnce("磁盘空间不足");
    useStudyStore.getState().selectSection(1);
    await session.close(false);
    expect(storage.close).not.toHaveBeenCalled();
    expect(session.useStatus.getState().closing).toBe("confirm");
    session.cancelClose();
    await session.close(true);
    expect(storage.close).not.toHaveBeenCalled();
    useStudyStore.getState().saveNote(null, "新内容");
    await session.close(false);
    expect(storage.save).toHaveBeenCalledTimes(3);
    expect(storage.close).toHaveBeenCalledTimes(1);
  });

  it("窗口销毁后，迟到的恢复结果不能重置当前学习状态", async () => {
    const storage = mockStorage();
    const session = createPersistence(storage, useStudyStore);
    const stop = session.start();
    stop();
    await vi.waitFor(() => expect(storage.readAsset).toHaveBeenCalledTimes(1));
    expect(useStudyStore.getState().materials).toHaveLength(0);
    expect(storage.ready).not.toHaveBeenCalled();
    expect(storage.save).not.toHaveBeenCalled();
  });
});
