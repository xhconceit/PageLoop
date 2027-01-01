import { webcrypto } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  contentDigest,
  desktopStorage,
  encodeAsset,
  getDesktopStorage,
  RevisionConflict,
  type SaveRequest,
} from "./index";

const material = {
  id: 1,
  materialName: "网络",
  book: { fileName: "网络.txt", digest: "a".repeat(64) },
  quiz: null,
  info: {
    title: "网络",
    author: "",
    format: "TXT",
    sectionCount: 1,
    sectionTitle: "第一节",
    questionCount: 0,
    questionTypes: "",
    independentCount: 0,
    currentQuestion: 0,
  },
  progress: { selectedSectionIndex: 0, marks: {}, notes: [], practice: { pages: {}, answers: {} } },
};
const generation = "491b45c6-3d01-44b0-8cd8-6cae24b1ea6f";
const otherGeneration = "ef865647-1b1d-423e-8b29-63d6bcfa8b88";
const library = { version: 1, generation, revision: 7, nextMaterialId: 2, materials: [material] };
const receipt = { generation, revision: 8 };
const request: SaveRequest = {
  version: 1,
  generation,
  requestId: "7:59b45e8d-665f-41a3-9b1d-29819e41697d",
  expectedRevision: 7,
  nextMaterialId: 2,
  order: [],
  upserts: [],
  removedIds: [1],
  assets: [],
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("桌面存取命令", () => {
  it("桌面桥缺失时拒绝打开资料库，不能静默进入临时会话", async () => {
    vi.stubGlobal("isTauri", true);
    const storage = getDesktopStorage();
    expect(storage).not.toBeNull();
    await expect(storage?.load()).rejects.toThrow("无法连接桌面存储");
    vi.stubGlobal("__TAURI__", { core: { invoke: vi.fn().mockResolvedValue(library) } });
    await expect(storage?.load()).resolves.toEqual(library);
  });

  it("只在成功读取后通知宿主开始编辑，拒绝异常响应", async () => {
    const invoke = vi
      .fn()
      .mockResolvedValueOnce(library)
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce(null);
    const storage = desktopStorage(invoke);
    await expect(storage.ready()).rejects.toThrow("尚未读取资料库");
    expect(invoke).not.toHaveBeenCalled();
    await storage.load();
    await expect(storage.ready()).rejects.toThrow("未就绪");
    await expect(storage.ready()).resolves.toBeUndefined();
    expect(invoke).toHaveBeenLastCalledWith("storage_ready");
  });

  it("回执一直未到时允许重试，迟到的回执不能改变超时结果", async () => {
    vi.useFakeTimers();
    let finish: (value: typeof receipt) => void = () => {
      throw new Error("未开始等待回执");
    };
    const response = new Promise<typeof receipt>((resolve) => {
      finish = resolve;
    });
    const invoke = vi
      .fn()
      .mockResolvedValueOnce(library)
      .mockReturnValueOnce(response)
      .mockResolvedValueOnce(receipt);
    const storage = desktopStorage(invoke);
    await storage.load();
    const result = vi.fn();
    const first = storage.save(request).then(result, result);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(result).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("超时") }),
    );
    await expect(storage.save(request)).resolves.toBe(8);
    finish(receipt);
    await first;
    expect(result).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("缺失或伪造的库代号不会开启会话，也不能读取原件", async () => {
    const invoke = vi
      .fn()
      .mockResolvedValueOnce({ ...library, generation: undefined })
      .mockResolvedValueOnce({ ...library, generation: "491b45c6-3d01-14b0-8cd8-6cae24b1ea6f" });
    const storage = desktopStorage(invoke);
    await expect(storage.load()).rejects.toThrow("资料库格式");
    await expect(storage.load()).rejects.toThrow("资料库格式");
    await expect(storage.readAsset(material.book.digest)).rejects.toThrow("资料库");
    await expect(storage.save(request)).rejects.toThrow("资料库");
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it("并发读库时迟到的旧代不得接管新会话，读件和保存均绑定第一次成功加载的库", async () => {
    let finish: (value: typeof library) => void = () => {
      throw new Error("未开始读库");
    };
    const old = new Promise<typeof library>((resolve) => {
      finish = resolve;
    });
    const invoke = vi
      .fn()
      .mockReturnValueOnce(old)
      .mockResolvedValueOnce(library)
      .mockRejectedValueOnce("CONFLICT");
    const storage = desktopStorage(invoke);
    const late = storage.load();
    await expect(storage.load()).resolves.toEqual(library);
    finish({ ...library, generation: otherGeneration });
    await expect(late).rejects.toBeInstanceOf(RevisionConflict);
    await expect(storage.save({ ...request, generation: otherGeneration })).rejects.toBeInstanceOf(
      RevisionConflict,
    );
    await expect(storage.readAsset(material.book.digest)).rejects.toBeInstanceOf(RevisionConflict);
    expect(invoke).toHaveBeenLastCalledWith("read_asset", {
      digest: material.book.digest,
      generation,
    });
    expect(invoke).toHaveBeenCalledTimes(3);
  });

  it("拒绝未知版本、重复编号、倒退的下一编号和无效摘要，不把损坏的资料库当作空库", async () => {
    const invoke = vi
      .fn()
      .mockResolvedValueOnce({ ...library, version: 2 })
      .mockResolvedValueOnce({ ...library, materials: [material, material] })
      .mockResolvedValueOnce({ ...library, nextMaterialId: 1 })
      .mockResolvedValueOnce({
        ...library,
        materials: [{ ...material, book: { ...material.book, digest: "../test" } }],
      })
      .mockResolvedValueOnce(library);
    const storage = desktopStorage(invoke);
    await expect(storage.load()).rejects.toThrow("资料库格式");
    await expect(storage.load()).rejects.toThrow("资料编号");
    await expect(storage.load()).rejects.toThrow("资料编号");
    await expect(storage.load()).rejects.toThrow("文件信息");
    await expect(storage.load()).resolves.toEqual(library);
    expect(invoke).toHaveBeenLastCalledWith("load_library");
  });

  it("上传跨分块的原件时保留完整的 Base64 内容", () => {
    const bytes = Uint8Array.from({ length: 65537 }, (_, i) => i % 256);
    expect(encodeAsset(bytes)).toBe(Buffer.from(bytes).toString("base64"));
  });

  it("直接读取二进制原件，拒绝与请求的摘要不符的内容", async () => {
    vi.stubGlobal("crypto", webcrypto);
    const bytes = Uint8Array.from({ length: 65537 }, (_, i) => i % 256);
    const digest = await contentDigest(bytes);
    const invoke = vi.fn().mockResolvedValueOnce(library).mockResolvedValue(bytes.buffer);
    const storage = desktopStorage(invoke);
    await storage.load();
    const received = await storage.readAsset(digest);
    expect(invoke).toHaveBeenCalledWith("read_asset", { digest, generation });
    expect(received.buffer).toBe(bytes.buffer);
    expect(Buffer.from(received).equals(Buffer.from(bytes))).toBe(true);
    await expect(storage.readAsset("0".repeat(64))).rejects.toThrow("原件校验失败");
  });

  it("切换到备用通道后仍能读取字节数组，并核对原件摘要", async () => {
    vi.stubGlobal("crypto", webcrypto);
    const bytes = new Uint8Array([0, 1, 128, 255]);
    const digest = await contentDigest(bytes);
    const invoke = vi
      .fn()
      .mockResolvedValueOnce(library)
      .mockResolvedValueOnce(bytes.buffer)
      .mockResolvedValueOnce([0, 1, 128, 255])
      .mockResolvedValueOnce([0, 1, 128, 254]);
    const storage = desktopStorage(invoke);
    await storage.load();
    expect((await storage.readAsset(digest)).buffer).toBe(bytes.buffer);
    await expect(storage.readAsset(digest)).resolves.toEqual(bytes);
    await expect(storage.readAsset(digest)).rejects.toThrow("原件校验失败");
  });

  it.each([-256, 256, 0.5, "0", null, Number.NaN])(
    "备用通道拒绝将无效字节 %s 强制转换为零",
    async (value) => {
      vi.stubGlobal("crypto", webcrypto);
      const digest = await contentDigest(new Uint8Array([0]));
      const invoke = vi.fn().mockResolvedValueOnce(library).mockResolvedValue([value]);
      const storage = desktopStorage(invoke);
      await storage.load();
      await expect(storage.readAsset(digest)).rejects.toThrow("未收到资料原件");
    },
  );

  it("拒绝把字符串当作原件响应", async () => {
    vi.stubGlobal("crypto", webcrypto);
    const bytes = new Uint8Array([0, 255, 1]);
    const invoke = vi.fn().mockResolvedValueOnce(library).mockResolvedValue(encodeAsset(bytes));
    const storage = desktopStorage(invoke);
    await storage.load();
    await expect(storage.readAsset(await contentDigest(bytes))).rejects.toThrow("未收到资料原件");
  });

  it("只接受下一版本的回执，区分并发冲突和可重试的读写失败", async () => {
    const invoke = vi
      .fn()
      .mockResolvedValueOnce(library)
      .mockResolvedValueOnce(8)
      .mockResolvedValueOnce({ generation: otherGeneration, revision: 8 })
      .mockResolvedValueOnce({ generation, revision: 7 })
      .mockResolvedValueOnce({ generation, revision: 9 })
      .mockRejectedValueOnce("CONFLICT")
      .mockRejectedValueOnce("磁盘已满")
      .mockResolvedValueOnce(receipt);
    const storage = desktopStorage(invoke);
    await expect(storage.load()).resolves.toEqual(library);
    await expect(storage.save(request)).rejects.toThrow("保存版本");
    await expect(storage.save(request)).rejects.toBeInstanceOf(RevisionConflict);
    await expect(storage.save(request)).rejects.toThrow("保存版本");
    await expect(storage.save(request)).rejects.toThrow("保存版本");
    await expect(storage.save(request)).rejects.toBeInstanceOf(RevisionConflict);
    await expect(storage.save(request)).rejects.toBe("磁盘已满");
    await expect(storage.save(request)).resolves.toBe(8);
    expect(invoke).toHaveBeenLastCalledWith("save_library", { request });
  });
});
