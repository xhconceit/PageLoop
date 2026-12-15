import {
  BackupFailure,
  type Library,
  type RecoveryCommands,
  type RecoveryReview,
  type RecoveryStatus,
} from "@pageloop/storage";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRecovery } from "./recovery";

const operationId = "bb43d928-e82c-4493-b44f-371872e2909a";
const generation = "be620674-f342-4325-9c40-e04e59e5e463";
const previous = {
  generation: "5d81a39d-d5a5-4982-89ca-cfc479e65f97",
  revision: 7,
  nextMaterialId: 9,
  materialCount: 0,
};
const active = {
  kind: "normal",
  generation: "9421fa26-d2a8-4276-aa01-72b05c480633",
  revision: 20,
  nextMaterialId: 16,
  materialCount: 3,
} as const;
const status: RecoveryStatus = {
  active,
  previous: [previous],
  interrupted: false,
  receipt: null,
  availableBytes: 200000000,
};
const preview: RecoveryReview = {
  backupId: "e283f908-ce7c-485b-8068-24f67a1bba14",
  createdAt: "2026-12-15T10:17:26.285606Z",
  sourceGeneration: previous.generation,
  sourceRevision: 7,
  sourceNextMaterialId: 9,
  target: active,
  generation,
  revision: 0,
  nextMaterialId: 16,
  materialCount: 0,
  objectCount: 0,
  totalBytes: 55,
  sha256: "3".repeat(64),
  availableBytes: 150000000,
  kind: "restore",
};
const receipt = { operationId, generation, kind: preview.kind };
const stops: Array<() => void> = [];

async function setup() {
  const load = vi
    .fn<() => Promise<Library>>()
    .mockResolvedValue({ version: 1, generation, revision: 0, nextMaterialId: 16, materials: [] });
  const bridge = {
    status: vi.fn<RecoveryCommands["status"]>().mockResolvedValue(status),
    choose: vi.fn<RecoveryCommands["choose"]>().mockResolvedValue(operationId),
    rollback: vi.fn<RecoveryCommands["rollback"]>().mockResolvedValue(operationId),
    prepare: vi.fn<RecoveryCommands["prepare"]>().mockResolvedValue(preview),
    source: vi.fn<RecoveryCommands["source"]>().mockReturnValue({ load, readAsset: vi.fn() }),
    finish: vi.fn<RecoveryCommands["finish"]>().mockResolvedValue(preview),
    cancel: vi.fn<RecoveryCommands["cancel"]>().mockResolvedValue(undefined),
    commit: vi.fn<RecoveryCommands["commit"]>().mockResolvedValue(receipt),
    result: vi.fn<RecoveryCommands["result"]>().mockResolvedValue(receipt),
    leave: vi.fn<RecoveryCommands["leave"]>().mockResolvedValue(undefined),
  };
  const session = createRecovery(bridge);
  const state = () => session.useRecoveryState.getState().state;
  const stop = session.start();
  stops.push(stop);
  await vi.waitFor(() => expect(state().phase).toBe("ready"));
  return { session, state, bridge, load, stop };
}

afterEach(() => {
  for (const stop of stops.splice(0)) {
    stop();
  }
});

describe("维护窗口的确认与回执", () => {
  it("取消时重新读取版本和可用空间，不能继续展示确认期间已经过期的目标", async () => {
    const { session, state, bridge } = await setup();
    await session.choose();
    bridge.status.mockResolvedValueOnce({
      ...status,
      active: { ...active, revision: 21 },
      availableBytes: 100000000,
    });
    await session.cancel();
    expect(state()).toMatchObject({
      status: { active: { revision: 21 }, availableBytes: 100000000 },
      task: { phase: "idle" },
    });
    expect(bridge.commit).not.toHaveBeenCalled();
  });

  it("每次选择只预检一次，错误的操作号、空库未额外确认或已取消均不能提交", async () => {
    const { session, state, bridge } = await setup();
    await Promise.all([session.choose(), session.choose()]);
    expect(bridge.choose).toHaveBeenCalledTimes(1);
    expect(state()).toMatchObject({ task: { phase: "review", preview } });
    await session.commit(previous.generation, true);
    await session.commit(operationId, false);
    await session.leave();
    await session.cancel();
    await session.commit(operationId, true);
    expect(bridge.cancel.mock.calls).toEqual([[operationId]]);
    expect(bridge.leave).not.toHaveBeenCalled();
    expect(bridge.commit).not.toHaveBeenCalled();
  });

  it.each([
    { sha256: "4".repeat(64) },
    { target: { ...active, revision: 21 } },
    { target: { ...active, nextMaterialId: 17 } },
    { generation: active.generation },
    { kind: "rollback" as const },
  ])("试读后封存信息变化时无确认入口 %o", async (changes) => {
    const { session, bridge, state } = await setup();
    bridge.finish.mockResolvedValue({ ...preview, ...changes });
    await session.choose();
    expect(state()).toMatchObject({
      task: { phase: "idle", error: expect.stringContaining("变化") },
    });
    expect(bridge.cancel.mock.calls).toEqual([[operationId]]);
    await session.commit(operationId, true);
    expect(bridge.commit).not.toHaveBeenCalled();
  });

  it("只允许选择保留的旧库代号，来源版本或目标改变后须重新检查", async () => {
    const { session, bridge, load } = await setup();
    await session.choose(active.generation);
    expect(bridge.rollback).not.toHaveBeenCalled();
    bridge.prepare
      .mockResolvedValueOnce({ ...preview, kind: "rollback", sourceRevision: 8 })
      .mockResolvedValueOnce({ ...preview, target: { ...active, revision: 21 } });
    await session.choose(previous.generation);
    await session.choose();
    expect(bridge.rollback.mock.calls).toEqual([[previous.generation]]);
    expect(load).not.toHaveBeenCalled();
    expect(bridge.finish).not.toHaveBeenCalled();
    expect(bridge.commit).not.toHaveBeenCalled();
  });

  it("取消后迟到的选择只撤销授权，撤销失败只能重试撤销", async () => {
    const { session, bridge, state } = await setup();
    let finish: (id: string) => void = () => {
      throw new Error("未选择");
    };
    bridge.choose.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    bridge.cancel.mockRejectedValueOnce(new BackupFailure("BUSY"));
    const choosing = session.choose();
    await session.cancel();
    finish(operationId);
    await choosing;
    await session.choose();
    await session.leave();
    expect(state()).toMatchObject({ task: { phase: "release-error" } });
    expect(bridge.leave).not.toHaveBeenCalled();
    expect(bridge.choose).toHaveBeenCalledTimes(1);
    expect(bridge.prepare).not.toHaveBeenCalled();
    await session.cancel();
    expect(bridge.cancel.mock.calls).toEqual([[operationId], [operationId]]);
    expect(state()).toMatchObject({ task: { phase: "idle" } });
  });

  it("提交和核对期间不能再选择、重提、取消和离开，核实回执后只能主动重启", async () => {
    const { session, bridge, state } = await setup();
    bridge.commit.mockRejectedValueOnce(new BackupFailure("PENDING"));
    bridge.result
      .mockRejectedValueOnce(new BackupFailure("BUSY"))
      .mockResolvedValueOnce({ ...receipt, generation: active.generation });
    await session.choose();
    await Promise.all([session.commit(operationId, true), session.commit(operationId, true)]);
    await session.cancel();
    await session.commit(operationId, true);
    await session.leave();
    await session.choose();
    await Promise.all([session.query(), session.query()]);
    expect(bridge.result).toHaveBeenCalledTimes(1);
    expect(state()).toMatchObject({ task: { phase: "pending" } });
    await session.query();
    expect(state()).toMatchObject({
      task: { phase: "pending", message: expect.stringContaining("人工恢复") },
    });
    await session.query();
    expect(state()).toMatchObject({ task: { phase: "committed", receipt } });
    expect(bridge.leave).not.toHaveBeenCalled();
    await session.choose();
    await Promise.all([session.leave(), session.leave()]);
    expect(bridge.cancel).not.toHaveBeenCalled();
    expect(bridge.choose).toHaveBeenCalledTimes(1);
    expect(bridge.commit.mock.calls).toEqual([[operationId, preview, true]]);
    expect(bridge.leave).toHaveBeenCalledTimes(1);
  });

  it("明确核实没有切换后才释放原候选并重读最新状态", async () => {
    const { session, bridge, state } = await setup();
    bridge.commit.mockRejectedValueOnce(new BackupFailure("CONFLICT"));
    bridge.result.mockResolvedValueOnce(null);
    bridge.status.mockResolvedValueOnce({ ...status, active: { ...active, revision: 21 } });
    await session.choose();
    await session.commit(operationId, true);
    expect(bridge.cancel).not.toHaveBeenCalled();
    await session.query();
    expect(bridge.result).toHaveBeenCalledBefore(bridge.cancel);
    expect(state()).toMatchObject({
      status: { active: { revision: 21 } },
      task: { phase: "idle", error: expect.stringContaining("本次未切换") },
    });
    await session.commit(operationId, true);
    expect(bridge.commit).toHaveBeenCalledTimes(1);
  });

  it("窗口卸载不接收迟到的封存结果", async () => {
    const { session, state, stop, bridge } = await setup();
    let finish: (review: RecoveryReview) => void = () => {
      throw new Error("未封存");
    };
    bridge.finish.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const choosing = session.choose();
    await vi.waitFor(() => expect(bridge.finish).toHaveBeenCalledTimes(1));
    stop();
    finish(preview);
    await choosing;
    expect(state()).not.toMatchObject({ task: { phase: "review" } });
    expect(bridge.cancel.mock.calls).toEqual([[operationId]]);
    expect(bridge.commit).not.toHaveBeenCalled();
  });
});
