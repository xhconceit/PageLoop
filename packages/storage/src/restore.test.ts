import { afterEach, assert, describe, expect, it, vi } from "vitest";
import { desktopStorage, MAX_BACKUP_ASSET_BYTES, type RestorePreview } from "./index";

const operationId = "bb43d928-e82c-4493-b44f-371872e2909a";
const preview: RestorePreview = {
  backupId: "e283f908-ce7c-485b-8068-24f67a1bba14",
  createdAt: "2026-12-15T10:17:26.285606Z",
  sourceGeneration: "5d81a39d-d5a5-4982-89ca-cfc479e65f97",
  sourceRevision: 7,
  sourceNextMaterialId: 9,
  targetGeneration: "9421fa26-d2a8-4276-aa01-72b05c480633",
  targetRevision: 20,
  targetNextMaterialId: 16,
  generation: "be620674-f342-4325-9c40-e04e59e5e463",
  revision: 0,
  nextMaterialId: 16,
  materialCount: 0,
  objectCount: 0,
  totalBytes: 55,
  sha256: "3".repeat(64),
};

function setup() {
  const send = vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>();
  const storage = desktopStorage(send);
  const preflight = storage.preflight;
  assert.isDefined(preflight);
  return { send, storage, preflight };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("恢复预检命令边界", () => {
  it("试读不传递路径，拒绝缺失或无效的原件编码", async () => {
    const { send, preflight } = setup();
    const source = preflight.source(operationId);
    send.mockResolvedValueOnce("").mockResolvedValueOnce("????");
    await expect(source.readAsset("../book.txt")).rejects.toMatchObject({ code: "INVALID" });
    expect(send).not.toHaveBeenCalled();
    await expect(source.readAsset(preview.sha256)).rejects.toMatchObject({ code: "INVALID" });
    await expect(source.readAsset(preview.sha256)).rejects.toMatchObject({ code: "INVALID" });
  });

  it("跨段读件保留原始字节，超限原件在解码前拒绝", async () => {
    const { send, preflight } = setup();
    const source = preflight.source(operationId);
    const bytes = Buffer.alloc(3 * 8192 + 2, 0xff);
    bytes[3 * 8192] = 0;
    send
      .mockResolvedValueOnce(bytes.toString("base64"))
      .mockResolvedValueOnce("AAAA".repeat(Math.ceil(MAX_BACKUP_ASSET_BYTES / 3)));
    const decoded = await source.readAsset(preview.sha256);
    expect(Buffer.from(decoded).equals(bytes)).toBe(true);
    await expect(source.readAsset(preview.sha256)).rejects.toMatchObject({ code: "LIMIT" });
  });

  it("操作编号和整包摘要仅允许约定格式", async () => {
    const { send, preflight } = setup();
    await expect(preflight.prepare("../book.zip")).rejects.toMatchObject({ code: "INVALID" });
    await expect(preflight.finish(operationId, "short")).rejects.toMatchObject({ code: "INVALID" });
    expect(send).not.toHaveBeenCalled();
  });

  it("按授权编号读候选，封存绑定整包摘要，关闭后仍使用正式库的代号", async () => {
    const { send, storage, preflight } = setup();
    const { generation, revision, nextMaterialId, sha256, targetGeneration } = preview;
    const library = { version: 1, generation, revision, nextMaterialId, materials: [] };
    send
      .mockResolvedValueOnce({ ...library, generation: targetGeneration, revision: 20 })
      .mockResolvedValueOnce(operationId)
      .mockResolvedValueOnce(preview)
      .mockResolvedValueOnce(library)
      .mockResolvedValueOnce("YQ==")
      .mockResolvedValueOnce(preview)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce("IO");
    await storage.load();
    expect(await preflight.choose()).toBe(operationId);
    expect(await preflight.prepare(operationId)).toEqual(preview);
    const source = preflight.source(operationId);
    expect(await source.load()).toEqual(library);
    expect(await source.readAsset(sha256)).toEqual(new Uint8Array([97]));
    expect(await preflight.finish(operationId, sha256)).toEqual(preview);
    await preflight.cancel(operationId);
    await expect(storage.readAsset(sha256)).rejects.toBe("IO");
    expect(send.mock.calls).toEqual([
      ["load_library"],
      ["choose_restore"],
      ["prepare_restore", { operationId }],
      ["load_restore", { operationId }],
      ["read_restore_asset", { operationId, digest: sha256 }],
      ["finish_restore", { operationId, sha256 }],
      ["cancel_restore", { operationId }],
      ["read_asset", { digest: sha256, generation: targetGeneration }],
    ]);
  });

  it("允许原库的另一份备份和来源下一编号更大的情况", async () => {
    const { send, preflight } = setup();
    const value = {
      ...preview,
      sourceGeneration: preview.targetGeneration,
      sourceNextMaterialId: 19,
      nextMaterialId: 19,
    };
    send.mockResolvedValue(value);
    expect(await preflight.prepare(operationId)).toEqual(value);
  });

  it.each([
    { generation: preview.targetGeneration },
    { generation: preview.sourceGeneration.toUpperCase() },
    { generation: preview.backupId },
    { revision: 1 },
    { targetRevision: -1 },
    { targetNextMaterialId: Number.MAX_SAFE_INTEGER + 1 },
    { sourceNextMaterialId: 0 },
    { nextMaterialId: 9 },
    { nextMaterialId: 17 },
    { sha256: "abc" },
    { materialCount: 1 },
    { objectCount: 1 },
    { path: "/private" },
  ])("准备和封存均拒绝异常元数据 %o", async (changes) => {
    const { send, preflight } = setup();
    send.mockResolvedValue({ ...preview, ...changes });
    await expect(preflight.prepare(operationId)).rejects.toMatchObject({ code: "INVALID" });
    await expect(preflight.finish(operationId, preview.sha256)).rejects.toMatchObject({
      code: "INVALID",
    });
  });

  it("取消选取返回空值，路径不能用作授权，格式错误与内容错误分开报告", async () => {
    const { send, preflight } = setup();
    send
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce("/book.zip")
      .mockRejectedValueOnce("UNSUPPORTED");
    expect(await preflight.choose()).toBeNull();
    await expect(preflight.choose()).rejects.toMatchObject({ code: "INVALID" });
    await expect(preflight.prepare(operationId)).rejects.toMatchObject({ code: "UNSUPPORTED" });
  });

  it("超时停止等待，不重试建库或自动封存，迟到响应不会改变结果", async () => {
    vi.useFakeTimers();
    const { send, preflight } = setup();
    let finish: (result: RestorePreview) => void = () => {
      throw new Error("未发出请求");
    };
    send.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const waiting = expect(preflight.prepare(operationId)).rejects.toMatchObject({ code: "IO" });
    await vi.advanceTimersByTimeAsync(120_000);
    await waiting;
    finish(preview);
    await vi.advanceTimersByTimeAsync(0);
    expect(send.mock.calls).toEqual([["prepare_restore", { operationId }]]);
    expect(vi.getTimerCount()).toBe(0);
  });
});
