import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import {
  type BackupExport,
  desktopStorage,
  type LibrarySource,
  type LibraryStorage,
  type RecoveryCommands,
  type RestorePreflight,
} from "./index";

const operationId = "bb43d928-e82c-4493-b44f-371872e2909a";
const generation = "5d81a39d-d5a5-4982-89ca-cfc479e65f97";
const backupId = "e283f908-ce7c-485b-8068-24f67a1bba14";
const receipt = {
  backupId,
  createdAt: "2026-12-15T10:17:26.285606Z",
  sourceGeneration: generation,
  sourceRevision: 7,
  materialCount: 0,
  objectCount: 0,
  totalBytes: 55,
  sha256: "3".repeat(64),
  fileName: `PageLoop-${backupId}.zip`,
};

function setup() {
  const send = vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>();
  const bridge = desktopStorage(send);
  const backup = bridge.backup;
  if (!backup) {
    throw new Error("缺少备份命令");
  }
  return { send, backup, bridge };
}

afterEach(() => {
  vi.useRealTimers();
});

it("导出、预检和整库恢复的试读接口只提供资料清单和原件读取", () => {
  expectTypeOf<keyof LibrarySource>().toEqualTypeOf<"load" | "readAsset">();
  expectTypeOf<LibraryStorage>().toExtend<LibrarySource>();
  expectTypeOf<ReturnType<BackupExport["source"]>>().toEqualTypeOf<LibrarySource>();
  expectTypeOf<ReturnType<RestorePreflight["source"]>>().toEqualTypeOf<LibrarySource>();
  expectTypeOf<ReturnType<RecoveryCommands["source"]>>().toEqualTypeOf<LibrarySource>();
});

describe("导出命令边界", () => {
  it("选择目录只返回操作编号，核对回执后单独签收", async () => {
    const { send, backup } = setup();
    send
      .mockResolvedValueOnce(operationId)
      .mockResolvedValueOnce(receipt)
      .mockResolvedValueOnce(receipt)
      .mockResolvedValueOnce(undefined);
    expect(await backup.choose()).toBe(operationId);
    expect(await backup.prepare(operationId, generation, 7)).toEqual(receipt);
    const actual = await backup.publish(operationId);
    expect(actual).toEqual(receipt);
    await backup.acknowledge(actual);
    expect(send.mock.calls).toEqual([
      ["choose_backup"],
      ["prepare_backup", { operationId, generation, revision: 7 }],
      ["publish_backup", { operationId }],
      ["acknowledge_backup", { backupId, sha256: receipt.sha256 }],
    ]);
  });

  it("拒绝不属于本窗口的版本和伪造的目录、数量、摘要", async () => {
    const { send, backup } = setup();
    send.mockResolvedValueOnce(receipt);
    await expect(backup.prepare(operationId, generation, 8)).rejects.toMatchObject({
      code: "CONFLICT",
    });
    for (const changes of [
      { fileName: "../book.zip" },
      { sourceGeneration: "bad" },
      { objectCount: 4097 },
      { totalBytes: 0 },
      { sha256: "short" },
    ]) {
      send.mockResolvedValueOnce({ ...receipt, ...changes });
      await expect(backup.publish(operationId)).rejects.toMatchObject({ code: "PENDING" });
    }
    expect(send).toHaveBeenCalledTimes(6);
  });

  it("发布超时、迟到回执及原任务忙都不能发起第二次目录选择或自动重试", async () => {
    vi.useFakeTimers();
    const { send, backup } = setup();
    let resolveLate: (value: unknown) => void = () => {
      throw new Error("未发出请求");
    };
    const late = new Promise<unknown>((resolve) => {
      resolveLate = resolve;
    });
    send.mockReturnValueOnce(late).mockRejectedValueOnce("BUSY").mockResolvedValueOnce(receipt);
    const waiting = expect(backup.publish(operationId)).rejects.toMatchObject({ code: "PENDING" });
    await vi.advanceTimersByTimeAsync(120_000);
    await waiting;
    resolveLate(receipt);
    await expect(backup.publish(operationId)).rejects.toMatchObject({ code: "PENDING" });
    expect(await backup.publish(operationId)).toEqual(receipt);
    expect(send.mock.calls).toEqual(Array(3).fill(["publish_backup", { operationId }]));
    expect(vi.getTimerCount()).toBe(0);
  });

  it("试读与活动库的代号和读件命令完全独立", async () => {
    const { send, backup, bridge } = setup();
    const empty = { version: 1, revision: 7, materials: [], nextMaterialId: 1 };
    send
      .mockResolvedValueOnce({ ...empty, generation })
      .mockResolvedValueOnce({ ...empty, generation: backupId })
      .mockResolvedValueOnce("YQ==")
      .mockRejectedValueOnce("IO");
    await bridge.load();
    const trial = backup.source(operationId);
    expect((await trial.load()).generation).toBe(backupId);
    const digest = receipt.sha256;
    expect(await trial.readAsset(digest)).toEqual(new Uint8Array([97]));
    await expect(bridge.readAsset(digest)).rejects.toBe("IO");
    expect(send.mock.calls.slice(1)).toEqual([
      ["load_backup", { operationId }],
      ["read_backup_asset", { operationId, digest }],
      ["read_asset", { digest, generation }],
    ]);
  });
});
