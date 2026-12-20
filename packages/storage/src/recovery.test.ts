import { afterEach, assert, describe, expect, it, vi } from "vitest";
import {
  desktopStorage,
  getDesktopRecovery,
  getDesktopStorage,
  type RecoveryReview,
} from "./index";

const operationId = "bb43d928-e82c-4493-b44f-371872e2909a";
const generation = "be620674-f342-4325-9c40-e04e59e5e463";
const target = {
  kind: "normal",
  generation: "9421fa26-d2a8-4276-aa01-72b05c480633",
  revision: 20,
  nextMaterialId: 16,
  materialCount: 3,
} as const;
const preview: RecoveryReview = {
  backupId: "e283f908-ce7c-485b-8068-24f67a1bba14",
  createdAt: "2026-12-15T10:17:26.285606Z",
  sourceGeneration: "5d81a39d-d5a5-4982-89ca-cfc479e65f97",
  sourceRevision: 7,
  sourceNextMaterialId: 9,
  target,
  generation,
  revision: 0,
  nextMaterialId: 16,
  materialCount: 0,
  objectCount: 0,
  totalBytes: 55,
  sha256: "3".repeat(64),
  availableBytes: 16000000000,
  kind: "restore",
};
const receipt = { operationId, generation, kind: preview.kind };

function setup() {
  const send = vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>();
  vi.stubGlobal("__PAGELOOP_MAINTENANCE__", true);
  vi.stubGlobal("__TAURI__", { core: { invoke: send } });
  const bridge = getDesktopRecovery();
  assert.isNotNull(bridge);
  return { send, bridge };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("维护命令协议", () => {
  it("保留宿主返回的资料库位置冲突，提示保全两边", async () => {
    const { bridge, send } = setup();
    send.mockRejectedValueOnce("LOCATION_CONFLICT");
    await expect(bridge.status()).rejects.toMatchObject({
      code: "LOCATION_CONFLICT",
      message: expect.stringContaining("保留新旧目录"),
    });
  });

  it("尚未登记的旧版资料库需要先正常启动完成迁移", async () => {
    const { bridge, send } = setup();
    send.mockRejectedValueOnce("UPGRADE_REQUIRED");
    await expect(bridge.status()).rejects.toMatchObject({
      code: "UPGRADE_REQUIRED",
      message: expect.stringContaining("正常启动新版"),
    });
  });

  it("普通窗口没有维护命令，维护窗口不能取得正式资料库和保存接口", () => {
    expect(getDesktopRecovery()).toBeNull();
    const { bridge } = setup();
    expect(getDesktopStorage()).toBeNull();
    expect(bridge.source(operationId)).not.toHaveProperty("save");
    expect(bridge.source(operationId)).not.toHaveProperty("ready");
  });

  it.each([
    { target: { ...target, revision: null } },
    { target: { ...target, kind: "missing" } },
    { target: { ...target, kind: "damaged" } },
    { target: { ...target, path: "/private" } },
    { nextMaterialId: 9 },
    { sourceNextMaterialId: 0 },
    { availableBytes: -1 },
    { generation: target.generation },
    { kind: "overwrite" },
    { path: "/private" },
  ])("准备及确认前封存均拒绝非法切换条件 %o", async (changes) => {
    const { bridge, send } = setup();
    send.mockResolvedValue({ ...preview, ...changes });
    await expect(bridge.prepare(operationId)).rejects.toMatchObject({ code: "INVALID" });
    await expect(bridge.finish(operationId, preview.sha256)).rejects.toMatchObject({
      code: "INVALID",
    });
  });

  it("不接受伪造的旧库标识、整包摘要和空库确认", async () => {
    const { bridge, send } = setup();
    await expect(bridge.rollback("../old")).rejects.toMatchObject({ code: "INVALID" });
    await expect(bridge.prepare("../zip")).rejects.toMatchObject({ code: "INVALID" });
    await expect(bridge.finish(operationId, "short")).rejects.toMatchObject({ code: "INVALID" });
    await expect(bridge.commit(operationId, preview, false)).rejects.toMatchObject({
      code: "INVALID",
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("拒绝重复旧库代号、当前库被列为旧库、回执与活动代号矛盾", async () => {
    const { bridge, send } = setup();
    const current = {
      generation: target.generation,
      revision: 20,
      nextMaterialId: 16,
      materialCount: 3,
    };
    const old = { ...current, generation: preview.sourceGeneration };
    const status = {
      active: target,
      previous: [old],
      interrupted: false,
      receipt: null,
      availableBytes: 10,
    };
    send
      .mockResolvedValueOnce({ ...status, previous: [old, old] })
      .mockResolvedValueOnce({ ...status, previous: [current] })
      .mockResolvedValueOnce({ ...status, receipt })
      .mockResolvedValueOnce(status);
    await expect(bridge.status()).rejects.toMatchObject({ code: "RECOVERY_REQUIRED" });
    await expect(bridge.status()).rejects.toMatchObject({ code: "RECOVERY_REQUIRED" });
    await expect(bridge.status()).rejects.toMatchObject({ code: "RECOVERY_REQUIRED" });
    await expect(bridge.status()).resolves.toEqual(status);
  });

  it("无效回执只能查询，不能把其他操作的切换回执当成本次结果", async () => {
    const { bridge, send } = setup();
    send
      .mockResolvedValueOnce({ ...receipt, generation: target.generation })
      .mockResolvedValueOnce({ ...receipt, operationId: preview.backupId })
      .mockResolvedValueOnce(null);
    await expect(bridge.commit(operationId, preview, true)).rejects.toMatchObject({
      code: "UNCERTAIN",
    });
    await expect(bridge.result(operationId)).rejects.toMatchObject({ code: "UNCERTAIN" });
    await expect(bridge.result(operationId)).resolves.toBeNull();
  });

  it("超时后的迟到成功不能触发重试，单独查询原操作核对结果", async () => {
    vi.useFakeTimers();
    const { bridge, send } = setup();
    let respond: (value: typeof receipt) => void = () => {
      throw new Error("未提交");
    };
    send
      .mockReturnValueOnce(
        new Promise((resolve) => {
          respond = resolve;
        }),
      )
      .mockResolvedValueOnce(receipt);
    const waiting = expect(bridge.commit(operationId, preview, true)).rejects.toMatchObject({
      code: "PENDING",
    });
    await vi.advanceTimersByTimeAsync(120_000);
    await waiting;
    respond(receipt);
    await expect(bridge.result(operationId)).resolves.toEqual(receipt);
    expect(send.mock.calls).toEqual([
      ["commit_recovery", { operationId, generation, sha256: preview.sha256, confirmEmpty: true }],
      ["recovery_result", { operationId }],
    ]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("重启时只签收匹配的切换回执，丢失签收响应后仍核对同一操作", async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({
        version: 1,
        generation,
        revision: 0,
        nextMaterialId: 16,
        materials: [],
      })
      .mockResolvedValueOnce(receipt)
      .mockRejectedValueOnce("UNCERTAIN")
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    const storage = desktopStorage(send);
    await storage.load();
    await expect(storage.ready()).resolves.toEqual(receipt);
    await expect(
      storage.acknowledgeRecovery({ ...receipt, operationId: preview.backupId }),
    ).rejects.toThrow();
    await expect(storage.acknowledgeRecovery(receipt)).rejects.toThrow();
    await expect(storage.ready()).resolves.toEqual(receipt);
    await storage.acknowledgeRecovery(receipt);
    expect(send.mock.calls).toEqual([
      ["load_library"],
      ["storage_ready"],
      ["acknowledge_recovery", { operationId, generation }],
      ["storage_ready"],
      ["acknowledge_recovery", { operationId, generation }],
    ]);
  });
});

it("普通启动发现损坏的切换回执时要求核实活动库，不能误报备份导出失败", async () => {
  const send = vi
    .fn()
    .mockResolvedValueOnce({
      version: 1,
      generation,
      revision: 0,
      nextMaterialId: 16,
      materials: [],
    })
    .mockResolvedValueOnce({ ...receipt, kind: "unknown" });
  const storage = desktopStorage(send);
  await storage.load();
  await expect(storage.ready()).rejects.toMatchObject({ code: "RECOVERY_REQUIRED" });
  expect(send.mock.calls).toEqual([["load_library"], ["storage_ready"]]);
});
