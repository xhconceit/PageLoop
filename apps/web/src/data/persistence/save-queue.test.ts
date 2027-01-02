import { createHash, webcrypto } from "node:crypto";
import { parseBookFile } from "@pageloop/reader";
import { type LibraryStorage, RevisionConflict, type SaveRequest } from "@pageloop/storage";
import { afterEach, assert, beforeEach, describe, expect, it, vi } from "vitest";
import { useStudyStore } from "../state/study-store";
import { readSnapshot } from "./library-snapshot";
import { createPersistence } from "./persistence";
import { createSaveQueue } from "./save-queue";

const text = "1.1 路由\n第一段\n1.2 交换\n第二段";
const generation = "491b45c6-3d01-44b0-8cd8-6cae24b1ea6f";
const record = {
  id: 2,
  materialName: "网络",
  info: {
    title: "网络",
    author: "",
    format: "TXT",
    sectionCount: 2,
    sectionTitle: "1.1 路由",
    questionCount: 0,
    questionTypes: "",
    independentCount: 0,
    currentQuestion: 0,
  },
  book: { fileName: "网络.txt", digest: createHash("sha256").update(text).digest("hex") },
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

async function openMaterials() {
  const { materials, attachMaterial } = useStudyStore.getState();
  await Promise.all(
    materials.map(async (item) => {
      if (!item.book) {
        attachMaterial(item, await item.load());
      }
    }),
  );
}

async function createWriter({ open = true } = {}) {
  const storage = mockStorage();
  const saved = await readSnapshot(storage);
  const report = vi.fn();
  const queue = createSaveQueue(storage, saved, report);
  useStudyStore.getState().restoreLibrary(saved.state);
  const stop = useStudyStore.subscribe(queue.enqueue);
  stops.push(stop, queue.dispose);
  expect(storage.readAsset).not.toHaveBeenCalled();
  if (open) {
    await openMaterials();
  }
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
  it("启动和进入阅读页不清理其他条目，离开只释放刚才打开的教材", async () => {
    const session = createPersistence(mockStorage(), useStudyStore);
    stops.push(session.start());
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("ready"));
    const { materials, attachMaterial } = useStudyStore.getState();
    const [first, second] = materials;
    assert(first && !first.book && second && !second.book);
    const unused = vi.spyOn(second, "release");
    const release = vi.spyOn(first, "release");
    session.keepMaterial(null);
    session.keepMaterial(first.id);
    attachMaterial(first, await first.load());
    session.keepMaterial(first.id);
    session.keepMaterial(null);
    expect(unused).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it.each(["history", "library"] as const)(
    "保存失败时，经 %s 打开的另一本教材仍可释放，重试只提交实际变更",
    async (source) => {
      const storage = mockStorage();
      storage.save.mockRejectedValueOnce(new Error("回执丢失"));
      const session = createPersistence(storage, useStudyStore);
      stops.push(session.start());
      await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("ready"));
      const { materials, attachMaterial, selectSection, openMaterial } = useStudyStore.getState();
      const [first, second] = materials;
      assert(first && !first.book && second && !second.book);
      session.keepMaterial(first.id);
      attachMaterial(first, await first.load());
      selectSection(1);
      session.keepMaterial(null);
      session.retry();
      await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("save-error"));

      session.keepMaterial(second.id);
      attachMaterial(second, await second.load());
      openMaterial(second.id, source);
      session.keepMaterial(null);
      const current = () => useStudyStore.getState().materials;
      expect(current().find((item) => item.id === second.id)?.book).toBeNull();
      expect(second.loaded()).toBeUndefined();
      expect(current().find((item) => item.id === first.id)?.book).toBeTruthy();
      expect(storage.save).toHaveBeenCalledTimes(1);

      session.retry();
      await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("saved"));
      expect(storage.save.mock.calls[1]?.[0]).toBe(storage.save.mock.calls[0]?.[0]);
      expect(current().every((item) => !item.book)).toBe(true);
      expect(current().find((item) => item.id === first.id)?.selectedSectionIndex).toBe(1);
      const expected = source === "library" ? [[{ order: [3, 2], upserts: [], assets: [] }]] : [];
      expect(storage.save.mock.calls.slice(2)).toMatchObject(expected);
    },
  );

  it("同一笔回执一次释放多本教材，清单只更新一次", async () => {
    const storage = mockStorage();
    const session = createPersistence(storage, useStudyStore);
    stops.push(session.start());
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("ready"));
    await openMaterials();
    const { selectSection, openMaterial, saveNote } = useStudyStore.getState();
    session.keepMaterial(2);
    selectSection(1);
    session.keepMaterial(3);
    openMaterial(3);
    saveNote(null, "第二本的笔记");
    session.keepMaterial(null);
    const before = useStudyStore.getState().materials;
    const changed = vi.fn();
    stops.push(useStudyStore.subscribe(changed));
    session.retry();
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("saved"));
    expect(storage.save.mock.calls).toMatchObject([
      [{ order: [3, 2], upserts: [{ id: 3 }, { id: 2 }] }],
    ]);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(before.every((item) => item.book)).toBe(true);
    expect(useStudyStore.getState().materials).toMatchObject([
      { id: 3, book: null, notes: [{ content: "第二本的笔记" }] },
      { id: 2, book: null, selectedSectionIndex: 1 },
    ]);
  });

  it("先收到回执的教材及时释放，下一本保存失败仍保留新编辑", async () => {
    const storage = mockStorage();
    let finish: (revision: number) => void = () => {
      throw new Error("首笔未开始");
    };
    const firstSave = new Promise<number>((resolve) => {
      finish = resolve;
    });
    storage.save.mockReturnValueOnce(firstSave).mockRejectedValueOnce(new Error("写入失败"));
    const session = createPersistence(storage, useStudyStore);
    stops.push(session.start());
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("ready"));
    const { materials, attachMaterial, selectSection, openMaterial } = useStudyStore.getState();
    const [first, second] = materials;
    assert(first && !first.book && second && !second.book);
    session.keepMaterial(first.id);
    attachMaterial(first, await first.load());
    selectSection(1);
    session.retry();
    await vi.waitFor(() => expect(storage.save).toHaveBeenCalledTimes(1));
    session.keepMaterial(second.id);
    attachMaterial(second, await second.load());
    openMaterial(second.id);
    selectSection(1);
    session.keepMaterial(null);
    finish(8);
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("save-error"));
    const [changed, saved] = useStudyStore.getState().materials;
    expect(saved).toMatchObject({ id: first.id, book: null, selectedSectionIndex: 1 });
    expect(changed?.book).toBeTruthy();
    expect(storage.save.mock.calls[1]?.[0]).toMatchObject({
      expectedRevision: 8,
      order: [3, 2],
      upserts: [{ id: second.id }],
    });
  });

  it("回执到达前重新打开其中一本，只释放仍在清单中的另一本", async () => {
    const storage = mockStorage();
    const session = createPersistence(storage, useStudyStore);
    stops.push(session.start());
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("ready"));
    await openMaterials();
    const { selectSection, openMaterial } = useStudyStore.getState();
    session.keepMaterial(2);
    selectSection(1);
    session.keepMaterial(3);
    openMaterial(3);
    selectSection(1);
    session.keepMaterial(2);
    openMaterial(2, "history");
    const reopened = useStudyStore.getState().materials[1];
    assert(reopened?.book);
    session.retry();
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("saved"));
    expect(useStudyStore.getState().materials[0]).toMatchObject({ id: 3, book: null });
    expect(useStudyStore.getState().materials[1]).toBe(reopened);
    session.keepMaterial(null);
    expect(useStudyStore.getState().materials[1]).toMatchObject({
      id: 2,
      book: null,
      selectedSectionIndex: 1,
    });
    expect(storage.save).toHaveBeenCalledTimes(1);
  });

  it("切书只保留当前教材，返回清单后迟到的加载不会重新挂载，也不触发写入", async () => {
    const storage = mockStorage();
    const session = createPersistence(storage, useStudyStore);
    stops.push(session.start());
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("ready"));
    const { materials, attachMaterial, setNoteDraft } = useStudyStore.getState();
    const [first, second] = materials;
    assert(first && !first.book && second && !second.book);
    session.keepMaterial(first.id);
    attachMaterial(first, await first.load());
    setNoteDraft(first.id, 0, null, "未确认的笔记");
    session.keepMaterial(second.id);
    expect(first.loaded()).toBeUndefined();
    expect(useStudyStore.getState().materials[0]?.book).toBeNull();
    const late = second.load();
    session.keepMaterial(null);
    attachMaterial(second, await late);
    expect(second.loaded()).toBeUndefined();
    expect(useStudyStore.getState().materials.every((item) => !item.book)).toBe(true);
    expect(useStudyStore.getState().noteDrafts[first.id]?.[0]?.content).toBe("未确认的笔记");
    expect(session.useStatus.getState().status.phase).toBe("ready");
    expect(storage.save).not.toHaveBeenCalled();
  });

  it("离开时保留尚未保存的学习记录，重试收到回执后释放并按最新进度重开", async () => {
    const storage = mockStorage();
    storage.save.mockRejectedValueOnce(new Error("回执丢失"));
    const session = createPersistence(storage, useStudyStore);
    stops.push(session.start());
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("ready"));
    const { materials, attachMaterial, selectSection } = useStudyStore.getState();
    const first = materials[0];
    assert(first && !first.book);
    session.keepMaterial(first.id);
    attachMaterial(first, await first.load());
    selectSection(1);
    session.keepMaterial(null);
    session.retry();
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("save-error"));
    expect(useStudyStore.getState().materials[0]?.book).toBeTruthy();
    session.retry();
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("saved"));
    expect(storage.save.mock.calls[1]?.[0]).toBe(storage.save.mock.calls[0]?.[0]);
    const released = useStudyStore.getState().materials[0];
    assert(released && !released.book);
    session.keepMaterial(released.id);
    const reopened = await released.load();
    attachMaterial(released, reopened);
    expect(reopened.selectedSectionIndex).toBe(1);
    expect(storage.readAsset).toHaveBeenCalledTimes(2);
    expect(session.useStatus.getState().status.phase).toBe("saved");
  });

  it("上一笔保存完成前已切书，回执只释放旧教材", async () => {
    const storage = mockStorage();
    const session = createPersistence(storage, useStudyStore);
    stops.push(session.start());
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("ready"));
    const { materials, attachMaterial, selectSection, openMaterial } = useStudyStore.getState();
    const [first, second] = materials;
    assert(first && !first.book && second && !second.book);
    session.keepMaterial(first.id);
    attachMaterial(first, await first.load());
    selectSection(1);
    session.keepMaterial(null);
    session.keepMaterial(second.id);
    const current = await second.load();
    attachMaterial(second, current);
    openMaterial(second.id, "history");
    session.retry();
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("saved"));
    const [closed, active] = useStudyStore.getState().materials;
    expect(closed).toMatchObject({ id: first.id, book: null, selectedSectionIndex: 1 });
    expect(active).toBe(current);
    expect(storage.save.mock.calls).toMatchObject([[{ upserts: [{ id: first.id }] }]]);
  });

  it("读取期间移除教材后，迟到的内容不会恢复已删除条目或写入其他教材", async () => {
    const { storage, actions, queue } = await createWriter({ open: false });
    const entry = actions.materials[0];
    assert(entry && !entry.book);
    const pending = entry.load();
    actions.removeMaterial(entry.id);
    actions.attachMaterial(entry, await pending);
    await queue.flush();
    expect(useStudyStore.getState().materials).toMatchObject([{ id: 3, book: null }]);
    expect(storage.save.mock.calls).toMatchObject([
      [{ removedIds: [2], order: [3], upserts: [], assets: [] }],
    ]);
  });

  it("即使两份资料最初共用同一份记录，标注和笔记也只写入编辑的资料", async () => {
    const { storage, actions, queue } = await createWriter();
    const range = { start: 0, end: 2 };
    actions.toggleTextMark("highlight", range);
    actions.saveNote(range, "摘录");
    await queue.flush();

    const [changed, other] = useStudyStore.getState().materials;
    expect(changed?.marks[0]?.highlight).toEqual([range]);
    expect(changed?.notes[0]?.content).toBe("摘录");
    expect(other).toMatchObject({ id: 3, marks: {}, notes: [] });
    expect(record.progress).toMatchObject({ marks: {}, notes: [] });
    expect(storage.save.mock.calls).toMatchObject([[{ upserts: [{ id: 2 }] }]]);
  });

  it("按需打开后输入笔记草稿不再逐项核对清单，确认后只保存当前资料", async () => {
    const { storage, actions, queue } = await createWriter({ open: false });
    const other = actions.materials[1];
    assert(other && !other.book);
    await openMaterials();
    const checkOther = vi.spyOn(other, "loaded");

    actions.setNoteDraft(2, 0, null, "笔");
    actions.setNoteDraft(2, 0, null, "笔记");
    expect(useStudyStore.getState().noteDrafts[2]?.[0]?.content).toBe("笔记");
    expect(checkOther).not.toHaveBeenCalled();
    expect(queue.hasChanges()).toBe(false);

    actions.saveNote(null, "笔记");
    actions.setNoteDraft(2, 0, null, null);
    await queue.flush();
    expect(storage.save.mock.calls).toMatchObject([
      [{ upserts: [{ id: 2, progress: { notes: [{ content: "笔记" }] } }] }],
    ]);
  });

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

  it("只复用未打开的教材时直接沿用摘要，不重复读取原件或加载整份资料", async () => {
    const { storage, actions, queue } = await createWriter({ open: false });
    const entry = actions.materials[0];
    assert(entry && !entry.book);
    const book = await entry.loadBook();
    if (!book.originalFile) {
      throw new Error("缺少教材原件");
    }
    const read = vi.spyOn(book.originalFile, "arrayBuffer");
    actions.replaceBook(book, { fileName: entry.bookFileName });
    actions.removeMaterial(2);
    actions.removeMaterial(3);
    await queue.flush();
    expect(entry.loaded()).toBeUndefined();
    expect(storage.readAsset).toHaveBeenCalledTimes(1);
    expect(read).not.toHaveBeenCalled();
    expect(storage.save.mock.calls[0]?.[0]).toMatchObject({
      order: [4],
      removedIds: [2, 3],
      upserts: [{ id: 4, book: record.book }],
      assets: [],
    });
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

  it("最后一个引用已保存移除，重新使用同一份教材仍须上传原件", async () => {
    const { storage, actions, queue } = await createWriter({ open: false });
    const entry = actions.materials[0];
    assert(entry && !entry.book);
    const book = await entry.loadBook();
    actions.removeMaterial(2);
    actions.removeMaterial(3);
    await queue.flush();
    actions.replaceBook(book, { fileName: entry.bookFileName });
    await queue.flush();
    expect(storage.save.mock.calls[1]?.[0]).toMatchObject({
      order: [4],
      removedIds: [],
      upserts: [{ id: 4, book: record.book }],
      assets: [{ digest: record.book.digest, base64: Buffer.from(text).toString("base64") }],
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

  it("重新选择内容相同的文件时先计算摘要，确认已经入库后免上传", async () => {
    const { storage, queue, actions } = await createWriter({ open: false });
    const book = await parseBookFile(new File([text], "另一个文件名.txt"));
    assert(book.originalFile);
    const read = vi.spyOn(book.originalFile, "arrayBuffer");
    actions.replaceBook(book, { fileName: "另一个文件名.txt" });
    await queue.flush();
    expect(read).toHaveBeenCalledTimes(1);
    expect(storage.readAsset).not.toHaveBeenCalled();
    expect(storage.save.mock.calls[0]?.[0]).toMatchObject({
      upserts: [{ id: 4, book: { digest: record.book.digest } }],
      assets: [],
    });
  });

  it("定时合并两次导入，同名同内容的教材只有一份上传字节，资料编号互相独立", async () => {
    const { storage, queue, actions } = await createWriter();
    const book = await parseBookFile(new File(["1.1 另一份教材\n新正文"], "教材.txt"));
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
    await openMaterials();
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
    await openMaterials();
    const actions = useStudyStore.getState();
    actions.setNoteDraft(2, 0, null, "尚未确认");
    const reload = () => window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    expect(reload()).toBe(false);
    actions.setNoteDraft(2, 0, null, null);
    expect(reload()).toBe(true);
    expect(storage.save).not.toHaveBeenCalled();
  });

  it("确认放弃草稿后，保存回执期间产生的新草稿仍须再次确认", async () => {
    const storage = mockStorage();
    const session = createPersistence(storage, useStudyStore);
    stops.push(session.start());
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("ready"));
    await openMaterials();
    const actions = useStudyStore.getState();
    actions.setNoteDraft(2, 0, null, "原草稿");
    await session.close(false);
    expect(session.useStatus.getState().closing).toBe("draft-close");
    actions.saveNote(null, "已确认的笔记");
    const stop = session.useStatus.subscribe(({ status }) => {
      if (status.phase === "saved") {
        stop();
        actions.setNoteDraft(2, 0, null, "新草稿");
      }
    });
    session.discardDrafts();
    await vi.waitFor(() => expect(session.useStatus.getState().closing).toBe("draft-close"));
    expect(storage.close).not.toHaveBeenCalled();
    expect(storage.save).toHaveBeenCalledTimes(1);
    expect(storage.save.mock.calls[0]?.[0].upserts[0]?.progress).toMatchObject({
      notes: [{ content: "已确认的笔记" }],
    });
    session.discardDrafts();
    await vi.waitFor(() => expect(storage.close).toHaveBeenCalledTimes(1));
    expect(storage.save).toHaveBeenCalledTimes(1);
  });

  it("桌面刷新必须等最后一笔成功，失败后留在原页面并用同一请求重试", async () => {
    const storage = mockStorage();
    const session = createPersistence(storage, useStudyStore);
    stops.push(session.start());
    await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("ready"));
    await openMaterials();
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
    await openMaterials();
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
    await openMaterials();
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
    storage.load.mockRejectedValueOnce(new Error("文件损坏"));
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
    await openMaterials();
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
    await openMaterials();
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
    await vi.waitFor(() => expect(storage.load).toHaveBeenCalledTimes(1));
    expect(storage.readAsset).not.toHaveBeenCalled();
    expect(useStudyStore.getState().materials).toHaveLength(0);
    expect(storage.ready).not.toHaveBeenCalled();
    expect(storage.save).not.toHaveBeenCalled();
  });
});
