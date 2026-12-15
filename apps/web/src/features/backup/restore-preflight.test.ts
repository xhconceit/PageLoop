import { createHash, webcrypto } from "node:crypto";
import {
  BackupFailure,
  type Library,
  type LibraryStorage,
  type RestorePreflight,
  type RestorePreview,
  type SaveRequest,
} from "@pageloop/storage";
import { afterEach, assert, beforeEach, describe, expect, it, vi } from "vitest";
import bookSource from "../../../../../tests/fixtures/backup-v1/book.txt?raw";
import quizSource from "../../../../../tests/fixtures/backup-v1/quiz.json?raw";
import valid from "../../../../../tests/fixtures/backup-v1/valid.json";
import { createPersistence } from "../reader/persistence";
import { useReaderStore } from "../reader/reader-store";

const operationId = "10d58538-c6d5-4c85-9323-856809a7a842";
const book = new TextEncoder().encode(bookSource);
const quiz = new TextEncoder().encode(quizSource);
const bookDigest = createHash("sha256").update(book).digest("hex");
const quizDigest = createHash("sha256").update(quiz).digest("hex");
const preview: RestorePreview = {
  backupId: "4de77076-f166-4e15-896b-749f305bf7da",
  createdAt: "2026-12-15T10:00:00Z",
  sourceGeneration: "8ac49a25-fbd2-42c3-8986-91f3a2913869",
  sourceRevision: 0,
  sourceNextMaterialId: 6,
  targetGeneration: "3ccfd187-2d22-4622-8512-a8b51bb38cba",
  targetRevision: 20,
  targetNextMaterialId: 16,
  materialCount: 2,
  objectCount: 2,
  totalBytes: 3470,
  sha256: "b".repeat(64),
  generation: "e39a8fc6-ecb0-4170-a34a-7394d2bad5ef",
  revision: 0,
  nextMaterialId: 16,
};
const candidate: Library = {
  version: 1,
  generation: preview.generation,
  revision: 0,
  nextMaterialId: 16,
  materials: valid.materials,
};
const active: Library = {
  version: 1,
  generation: preview.targetGeneration,
  revision: 20,
  nextMaterialId: 16,
  materials: valid.materials.slice(0, 1).map((item) => ({ ...item, quiz: null })),
};

const stops: Array<() => void> = [];
async function openSession() {
  const source = {
    load: vi.fn<LibraryStorage["load"]>().mockResolvedValue(candidate),
    readAsset: vi.fn<LibraryStorage["readAsset"]>(async (digest) =>
      digest === bookDigest ? book : quiz,
    ),
  };
  const bridge = {
    choose: vi.fn<RestorePreflight["choose"]>().mockResolvedValue(operationId),
    prepare: vi.fn<RestorePreflight["prepare"]>().mockResolvedValue(preview),
    source: vi.fn<RestorePreflight["source"]>().mockReturnValue(source),
    finish: vi.fn<RestorePreflight["finish"]>().mockResolvedValue(preview),
    cancel: vi.fn<RestorePreflight["cancel"]>().mockResolvedValue(undefined),
  };
  const storage = {
    backup: {
      choose: vi.fn(),
      prepare: vi.fn(),
      source: vi.fn(),
      publish: vi.fn(),
      acknowledge: vi.fn(),
      cancel: vi.fn(),
    },
    preflight: bridge,
    load: vi.fn<LibraryStorage["load"]>().mockResolvedValue(active),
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
  const preflight = session.preflight;
  assert.isDefined(preflight);
  await vi.waitFor(() => expect(session.useStatus.getState().status.phase).toBe("ready"));
  const state = () => session.useStatus.getState().preflight;
  const start = () => {
    preflight.open();
    return preflight.run();
  };
  return { source, bridge, storage, session, preflight, state, start, stop };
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

describe("恢复预检只读流程", () => {
  it("两份同名资料各自完成试读，封存不接管当前库，关闭后仍可按原版本保存", async () => {
    const { storage, source, bridge, state, start, preflight, session } = await openSession();
    const before = useReaderStore.getState();
    await Promise.all([start(), start()]);
    expect(bridge.choose).toHaveBeenCalledTimes(1);
    expect(bridge.prepare.mock.calls).toEqual([[operationId]]);
    expect(source.readAsset.mock.calls).toEqual([
      [bookDigest],
      [quizDigest],
      [bookDigest],
      [quizDigest],
    ]);
    expect(bridge.finish.mock.calls).toEqual([[operationId, preview.sha256]]);
    expect(state()).toEqual({ phase: "complete", operationId, preview });
    expect(bridge.cancel).not.toHaveBeenCalled();
    expect(storage.save).not.toHaveBeenCalled();
    expect(storage.load).toHaveBeenCalledTimes(1);
    expect(storage.ready).toHaveBeenCalledTimes(1);
    expect(storage.readAsset).toHaveBeenCalledTimes(1);
    expect(useReaderStore.getState()).toBe(before);
    await Promise.all([preflight.cancel(), preflight.cancel()]);
    expect(bridge.cancel.mock.calls).toEqual([[operationId]]);
    expect(state().phase).toBe("idle");
    before.saveNote(null, "继续学习");
    session.retry();
    await vi.waitFor(() => expect(storage.save).toHaveBeenCalledTimes(1));
    expect(storage.save.mock.calls[0]?.[0]).toMatchObject({
      generation: active.generation,
      expectedRevision: 20,
      nextMaterialId: 16,
      order: [3],
      upserts: [{ quiz: null, progress: { notes: [{ content: "继续学习" }] } }],
    });
  });

  it("空备份保留已分配的编号，不从当前库读原件", async () => {
    const { bridge, source, state, start, storage } = await openSession();
    const empty = {
      ...preview,
      materialCount: 0,
      objectCount: 0,
      sourceNextMaterialId: 19,
      nextMaterialId: 19,
    };
    bridge.prepare.mockResolvedValue(empty);
    bridge.finish.mockResolvedValue(empty);
    source.load.mockResolvedValue({ ...candidate, materials: [], nextMaterialId: 19 });
    await start();
    expect(state()).toEqual({ phase: "complete", operationId, preview: empty });
    expect(source.readAsset).not.toHaveBeenCalled();
    expect(storage.readAsset).toHaveBeenCalledTimes(1);
    expect(useReaderStore.getState().nextMaterialId).toBe(16);
  });

  it("与导入、导出、关闭和刷新互斥，未保存时不触发排空队列", async () => {
    const { start, preflight, session, state, storage, bridge } = await openSession();
    const finish = session.beginQuizImport(new AbortController().signal);
    assert.isDefined(finish);
    await start();
    expect(state().phase).toBe("idle");
    finish();
    session.backup?.open();
    expect(session.useStatus.getState().backup.phase).toBe("confirm");
    await start();
    expect(state().phase).toBe("idle");
    await session.backup?.cancel();
    preflight.open();
    session.backup?.open();
    expect(session.useStatus.getState().backup.phase).toBe("idle");
    expect(session.beginQuizImport(new AbortController().signal)).toBeUndefined();
    await session.close(false);
    session.requestReload();
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(storage.close).not.toHaveBeenCalled();
    expect(storage.reload).not.toHaveBeenCalled();
    await preflight.cancel();
    useReaderStore.getState().saveNote(null, "未提交的笔记");
    await start();
    expect(state().phase).toBe("idle");
    expect(bridge.choose).not.toHaveBeenCalled();
    expect(storage.save).not.toHaveBeenCalled();
  });

  it.each([
    { targetGeneration: preview.sourceGeneration },
    { targetRevision: 21 },
    { targetNextMaterialId: 10 },
    { objectCount: 3 },
    { sourceNextMaterialId: 3 },
  ])("来源或目标与预览不符时不试读和封存 %o", async (changes) => {
    const { start, state, bridge, storage, source } = await openSession();
    bridge.prepare.mockResolvedValue({ ...preview, ...changes });
    await start();
    expect(state().phase).toBe("failed");
    expect(source.readAsset).not.toHaveBeenCalled();
    expect(bridge.finish).not.toHaveBeenCalled();
    expect(bridge.cancel.mock.calls).toEqual([[operationId]]);
    expect(storage.save).not.toHaveBeenCalled();
  });

  it.each([
    { generation: preview.sourceGeneration },
    { revision: 1 },
    { nextMaterialId: 6 },
    { materials: [] },
  ])("重开的候选与预览不符则拒绝 %o", async (changes) => {
    const { start, state, bridge, source } = await openSession();
    source.load.mockResolvedValue({ ...candidate, ...changes });
    await start();
    expect(state().phase).toBe("failed");
    expect(source.readAsset).not.toHaveBeenCalled();
    expect(bridge.finish).not.toHaveBeenCalled();
  });

  it("故障或内容损坏不从现库补件，不泄露原始错误", async () => {
    const { start, state, bridge, source, storage } = await openSession();
    source.readAsset.mockRejectedValue(new Error("私密内容"));
    await start();
    expect(state()).toEqual({ phase: "failed", message: expect.stringContaining("无法校验") });
    expect(storage.readAsset).toHaveBeenCalledTimes(1);
    expect(bridge.finish).not.toHaveBeenCalled();
    expect(bridge.cancel).toHaveBeenCalledWith(operationId);
  });

  it("封存结果与预览不符时不报告通过", async () => {
    const { start, state, bridge } = await openSession();
    bridge.finish.mockResolvedValue({ ...preview, sha256: "a".repeat(64) });
    await start();
    expect(state().phase).toBe("failed");
    expect(bridge.cancel).toHaveBeenCalledWith(operationId);
  });

  it("取消后迟到的成功不能继续试读，等待撤销时禁止新任务", async () => {
    const { start, state, bridge, preflight, source } = await openSession();
    let finish: (value: typeof book) => void = () => {
      throw new Error("未开始");
    };
    source.readAsset.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const running = start();
    await vi.waitFor(() => expect(source.readAsset).toHaveBeenCalledTimes(1));
    await preflight.cancel();
    expect(state().phase).toBe("cancelling");
    await start();
    expect(bridge.choose).toHaveBeenCalledTimes(1);
    finish(book);
    await running;
    expect(bridge.finish).not.toHaveBeenCalled();
    expect(bridge.cancel.mock.calls).toEqual([[operationId]]);
    expect(state().phase).toBe("idle");
  });

  it("释放失败时只重试释放，不重建或再次封存", async () => {
    const { start, state, preflight, bridge } = await openSession();
    await start();
    bridge.cancel.mockRejectedValueOnce(new BackupFailure("IO"));
    await preflight.cancel();
    expect(state()).toEqual({ phase: "release-error", operationId });
    await start();
    await preflight.cancel();
    expect(state().phase).toBe("idle");
    expect(bridge.cancel.mock.calls).toEqual([[operationId], [operationId]]);
    expect(bridge.prepare).toHaveBeenCalledTimes(1);
    expect(bridge.finish).toHaveBeenCalledTimes(1);
  });

  it("窗口卸载后撤销原授权，不接收迟到的封存结果", async () => {
    const { start, state, stop, bridge } = await openSession();
    let finish: (value: RestorePreview) => void = () => {
      throw new Error("未开始");
    };
    bridge.finish.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const running = start();
    await vi.waitFor(() => expect(bridge.finish).toHaveBeenCalledTimes(1));
    stop();
    finish(preview);
    await running;
    expect(state().phase).not.toBe("complete");
    expect(bridge.cancel.mock.calls).toEqual([[operationId]]);
  });
});
