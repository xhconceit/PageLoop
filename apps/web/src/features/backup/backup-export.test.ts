import { createHash, webcrypto } from "node:crypto";
import {
  type BackupExport,
  BackupFailure,
  type BackupSummary,
  type Library,
  type LibraryStorage,
  RevisionConflict,
  type SaveRequest,
} from "@pageloop/storage";
import { afterEach, assert, beforeEach, describe, expect, it, vi } from "vitest";
import { createPersistence } from "../reader/persistence";
import { useReaderStore } from "../reader/reader-store";

const generation = "3ccfd187-2d22-4622-8512-a8b51bb38cba";
const backupId = "4de77076-f166-4e15-896b-749f305bf7da";
const operation = "10d58538-c6d5-4c85-9323-856809a7a842";
const book = new TextEncoder().encode("1.1 第一节\n内容。");
const record = {
  id: 1,
  materialName: "教材",
  book: { fileName: "书.txt", digest: createHash("sha256").update(book).digest("hex") },
  quiz: null,
  progress: {
    version: 1,
    selectedSectionIndex: 0,
    marks: {},
    notes: [],
    practice: { pages: {}, answers: {} },
  },
};
const library: Library = {
  version: 1,
  generation,
  revision: 7,
  nextMaterialId: 2,
  materials: [record],
};
const summary: BackupSummary = {
  backupId,
  createdAt: "2026-12-15T10:00:00Z",
  sourceGeneration: generation,
  sourceRevision: 7,
  materialCount: 1,
  objectCount: 1,
  totalBytes: 600,
  sha256: "b".repeat(64),
  fileName: `PageLoop-${backupId}.zip`,
};

function deferred<T>() {
  let finish: (value: T) => void = () => {
    throw new Error("未开始");
  };
  const result = new Promise<T>((resolve) => {
    finish = resolve;
  });
  return { result, finish };
}

const stops: Array<() => void> = [];
async function openSession() {
  const source = {
    load: vi.fn<LibraryStorage["load"]>().mockResolvedValue(library),
    readAsset: vi.fn<LibraryStorage["readAsset"]>().mockResolvedValue(book),
  };
  const bridge = {
    choose: vi.fn<BackupExport["choose"]>().mockResolvedValue(operation),
    prepare: vi.fn<BackupExport["prepare"]>().mockResolvedValue(summary),
    source: vi.fn<BackupExport["source"]>().mockReturnValue(source),
    publish: vi.fn<BackupExport["publish"]>().mockResolvedValue(summary),
    acknowledge: vi.fn<BackupExport["acknowledge"]>().mockResolvedValue(undefined),
    cancel: vi.fn<BackupExport["cancel"]>().mockResolvedValue(undefined),
  };
  const storage = {
    backup: bridge,
    load: vi.fn<LibraryStorage["load"]>().mockResolvedValue(library),
    readAsset: vi.fn<LibraryStorage["readAsset"]>().mockResolvedValue(book),
    save: vi.fn(async (request: SaveRequest) => request.expectedRevision + 1),
    ready: vi.fn<LibraryStorage["ready"]>().mockResolvedValue(null),
    acknowledgeRecovery: vi
      .fn<LibraryStorage["acknowledgeRecovery"]>()
      .mockResolvedValue(undefined),
    reload: vi.fn<LibraryStorage["reload"]>().mockResolvedValue(undefined),
    close: vi.fn<LibraryStorage["close"]>().mockResolvedValue(undefined),
  };
  const session = createPersistence(storage, useReaderStore);
  const stop = session.start();
  stops.push(stop);
  const backup = session.backup;
  assert.isDefined(backup);
  await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("ready"));
  const state = () => session.useStatus.getState().backup;
  const start = () => {
    backup.open();
    return backup.prepare();
  };
  return { source, bridge, storage, session, backup, state, start, stop };
}

beforeEach(() => {
  vi.stubGlobal("crypto", webcrypto);
  useReaderStore.setState(useReaderStore.getInitialState());
});

afterEach(() => {
  for (const stop of stops.splice(0)) {
    stop();
  }
  vi.unstubAllGlobals();
});

describe("单次备份与窗口的保存队列", () => {
  it("合并编辑后，回执期间新增的笔记也必须确认，再固定同一代的最新版本", async () => {
    const { start, state, session, storage, bridge, source, backup } = await openSession();
    const reader = useReaderStore.getState();
    reader.saveNote(null, "开头");
    reader.saveNote(null, "合并后");
    const unsubscribe = session.useStatus.subscribe(({ status }) => {
      if (status.phase === "saved") {
        unsubscribe();
        reader.saveNote(null, "通知期间补充");
      }
    });
    bridge.prepare.mockResolvedValue({ ...summary, sourceRevision: 9 });
    source.load.mockResolvedValue({ ...library, revision: 9 });
    await Promise.all([start(), start()]);
    expect(storage.save).toHaveBeenCalledTimes(2);
    expect(storage.save.mock.calls[0]?.[0]).toMatchObject({
      expectedRevision: 7,
      upserts: [{ progress: { notes: [{ content: "合并后" }] } }],
    });
    expect(storage.save.mock.calls[1]?.[0]).toMatchObject({
      expectedRevision: 8,
      upserts: [{ progress: { notes: [{ content: "通知期间补充" }] } }],
    });
    expect(bridge.choose).toHaveBeenCalledTimes(1);
    expect(bridge.prepare.mock.calls).toEqual([[operation, generation, 9]]);
    expect(bridge.source).toHaveBeenCalledWith(operation);
    expect(source.readAsset).toHaveBeenCalledWith(record.book.digest);
    expect(state().phase).toBe("review");
    expect(bridge.publish).not.toHaveBeenCalled();
    await backup.cancel();
    expect(bridge.cancel.mock.calls).toEqual([[operation]]);
  });

  it("保存回执超时立即停止，下次仍用原请求确认，不能导出旧版本", async () => {
    const { start, state, storage, bridge, source, backup } = await openSession();
    storage.save.mockRejectedValueOnce(new Error("回执超时"));
    useReaderStore.getState().saveNote(null, "没有回执");
    await start();
    expect(state().phase).toBe("failed");
    expect(bridge.prepare).not.toHaveBeenCalled();
    expect(bridge.cancel).toHaveBeenCalledWith(operation);
    expect(useReaderStore.getState().materials[0]?.notes[0]?.content).toBe("没有回执");
    await backup.cancel();
    bridge.prepare.mockResolvedValue({ ...summary, sourceRevision: 8 });
    source.load.mockResolvedValue({ ...library, revision: 8 });
    await start();
    expect(storage.save.mock.calls[1]).toEqual(storage.save.mock.calls[0]);
    expect(bridge.prepare.mock.calls).toEqual([[operation, generation, 8]]);
    expect(state().phase).toBe("review");
  });

  it("写入冲突时保留输入，不得试读或发布", async () => {
    const { storage, bridge, start, backup, state } = await openSession();
    storage.save.mockRejectedValue(new RevisionConflict());
    useReaderStore.getState().saveNote(null, "冲突草稿");
    await start();
    await backup.publish();
    expect(state()).toEqual({ phase: "failed", message: new RevisionConflict().message });
    expect(storage.save).toHaveBeenCalledTimes(1);
    expect(bridge.prepare).not.toHaveBeenCalled();
    expect(bridge.publish).not.toHaveBeenCalled();
    expect(useReaderStore.getState().materials[0]?.notes[0]?.content).toBe("冲突草稿");
  });

  it("换题读取未完成时不能选择位置，保存和快照期间禁止新导入，试读时恢复编辑", async () => {
    const { session, start, bridge, state, source, storage, backup } = await openSession();
    const original = new AbortController();
    const finish = session.beginQuizImport(original.signal);
    assert.isDefined(finish);
    const second = session.beginQuizImport(new AbortController().signal);
    assert.isDefined(second);
    original.abort();
    finish();
    await start();
    expect(bridge.choose).not.toHaveBeenCalled();
    second();

    const trial = deferred<typeof book>();
    source.readAsset.mockReturnValue(trial.result);
    const preparing = start();
    expect(session.beginQuizImport(new AbortController().signal)).toBeUndefined();
    await vi.waitFor(() => expect(source.readAsset).toHaveBeenCalledTimes(1));
    expect(state().phase).toBe("validating");
    const next = session.beginQuizImport(new AbortController().signal);
    assert.isDefined(next);
    next();
    useReaderStore.getState().saveNote(null, "快照后编辑");
    session.retry();
    await vi.waitFor(() => expect(storage.save).toHaveBeenCalledTimes(1));
    trial.finish(book);
    await preparing;
    await backup.publish();
    expect(state()).toEqual({ phase: "complete", summary, acknowledged: true });
    expect(bridge.prepare).toHaveBeenCalledTimes(1);
    expect(useReaderStore.getState().materials[0]?.notes[0]?.content).toBe("快照后编辑");
    expect(storage.readAsset).toHaveBeenCalledTimes(1);
    expect(storage.ready).toHaveBeenCalledTimes(1);
  });

  it("试读发现小节越界即放弃候选，活动资料和保存队列不变", async () => {
    const { start, source, bridge, storage, state } = await openSession();
    source.load.mockResolvedValue({
      ...library,
      materials: [{ ...record, progress: { ...record.progress, selectedSectionIndex: 5 } }],
    });
    await start();
    expect(state().phase).toBe("failed");
    expect(bridge.cancel.mock.calls).toEqual([[operation]]);
    expect(bridge.publish).not.toHaveBeenCalled();
    expect(storage.save).not.toHaveBeenCalled();
    expect(useReaderStore.getState().materials[0]?.selectedSectionIndex).toBe(0);
  });

  it("候选库代号不符时不读原件", async () => {
    const { start, state, bridge, source } = await openSession();
    source.load.mockResolvedValue({ ...library, generation: backupId });
    await start();
    expect(state().phase).toBe("failed");
    expect(source.readAsset).not.toHaveBeenCalled();
    expect(bridge.cancel).toHaveBeenCalledWith(operation);
  });

  it("选择位置后取消，迟到的快照无法继续试读，结束任务前不能重开", async () => {
    const { start, backup, bridge, state } = await openSession();
    const prepared = deferred<BackupSummary>();
    bridge.prepare.mockReturnValue(prepared.result);
    const running = start();
    await vi.waitFor(() => expect(bridge.prepare).toHaveBeenCalled());
    await backup.cancel();
    expect(state().phase).toBe("cancelling");
    await start();
    expect(bridge.choose).toHaveBeenCalledTimes(1);
    prepared.finish(summary);
    await running;
    expect(bridge.source).not.toHaveBeenCalled();
    expect(bridge.cancel.mock.calls).toEqual([[operation]]);
    expect(state().phase).toBe("idle");
  });

  it("窗口销毁使迟到的选址结果失效，释放授权且不开始快照", async () => {
    const { start, stop, bridge } = await openSession();
    const choice = deferred<string>();
    bridge.choose.mockReturnValue(choice.result);
    const preparing = start();
    stop();
    choice.finish(operation);
    await preparing;
    expect(bridge.cancel).toHaveBeenCalledWith(operation);
    expect(bridge.prepare).not.toHaveBeenCalled();
  });
});

describe("备份提交边界", () => {
  it("确认之前禁止发布，等待或丢失回执时阻止退出、刷新、取消及新导出，只能重查原操作", async () => {
    const { start, backup, bridge, session, storage, state } = await openSession();
    await start();
    expect(state().phase).toBe("review");
    expect(bridge.publish).not.toHaveBeenCalled();
    bridge.publish.mockRejectedValueOnce(new BackupFailure("PENDING"));
    await Promise.all([backup.publish(), backup.publish(), backup.cancel()]);
    expect(state().phase).toBe("pending");
    await backup.cancel();
    await session.close(false);
    session.requestReload();
    expect(storage.close).not.toHaveBeenCalled();
    expect(storage.reload).not.toHaveBeenCalled();
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    await start();
    await backup.publish();
    expect(bridge.choose).toHaveBeenCalledTimes(1);
    expect(bridge.prepare).toHaveBeenCalledTimes(1);
    expect(bridge.publish.mock.calls).toEqual([[operation], [operation]]);
    expect(bridge.cancel).not.toHaveBeenCalled();
    expect(state()).toEqual({ phase: "complete", summary, acknowledged: true });
    expect(bridge.acknowledge.mock.calls).toEqual([[summary]]);
    await session.close(false);
    expect(storage.close).toHaveBeenCalledTimes(1);
  });

  it.each(["NO_SPACE", "EXISTS"] as const)(
    "已确认未发布时释放候选并显示 %s 的操作提示",
    async (code) => {
      const { start, backup, bridge, state } = await openSession();
      const failure = new BackupFailure(code);
      bridge.publish.mockRejectedValue(failure);
      await start();
      await backup.publish();
      expect(state()).toEqual({ phase: "failed", message: failure.message });
      expect(bridge.cancel).toHaveBeenCalledWith(operation);
    },
  );

  it("回执和预览摘要不一致，不报告成功或自动重做，保留现场并允许退出", async () => {
    const { start, backup, bridge, state, storage, session } = await openSession();
    bridge.publish.mockResolvedValue({ ...summary, sha256: "c".repeat(64) });
    await start();
    await backup.publish();
    expect(state().phase).toBe("uncertain");
    expect(bridge.acknowledge).not.toHaveBeenCalled();
    await backup.cancel();
    await start();
    expect(bridge.prepare).toHaveBeenCalledTimes(1);
    expect(bridge.cancel).not.toHaveBeenCalled();
    await session.close(false);
    expect(storage.close).toHaveBeenCalledTimes(1);
  });

  it("重开同一目录时收到上次回执，须明确本次没有新建备份", async () => {
    const { start, bridge, state } = await openSession();
    bridge.choose.mockResolvedValue(summary);
    await start();
    expect(state()).toEqual({ phase: "recovered", summary, acknowledged: true });
    expect(bridge.acknowledge.mock.calls).toEqual([[summary]]);
    expect(bridge.prepare).not.toHaveBeenCalled();
    expect(bridge.publish).not.toHaveBeenCalled();
  });

  it("发布成功但签收失败时保留成功回执，不能重新发布或取消", async () => {
    const { start, backup, bridge, state } = await openSession();
    bridge.acknowledge.mockRejectedValue(new BackupFailure("IO"));
    await start();
    await backup.publish();
    expect(state()).toEqual({ phase: "complete", summary, acknowledged: false });
    await backup.publish();
    await backup.cancel();
    expect(bridge.publish).toHaveBeenCalledTimes(1);
    expect(bridge.cancel).not.toHaveBeenCalled();
  });
});
