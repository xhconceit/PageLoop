import { createHash, webcrypto } from "node:crypto";
import type { Library, LibraryStorage } from "@pageloop/storage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import bookSource from "../../../../../tests/fixtures/backup-v1/book.txt?raw";
import invalidQuestion from "../../../../../tests/fixtures/backup-v1/invalid-question.json";
import invalidRange from "../../../../../tests/fixtures/backup-v1/invalid-range.json";
import quizSource from "../../../../../tests/fixtures/backup-v1/quiz.json?raw";
import valid from "../../../../../tests/fixtures/backup-v1/valid.json";
import { validateBackupContents } from "./backup-validation";

const book = new TextEncoder().encode(bookSource);
const quiz = new TextEncoder().encode(quizSource);
const bookDigest = createHash("sha256").update(book).digest("hex");
const quizDigest = createHash("sha256").update(quiz).digest("hex");

function backup(
  data: Omit<Library, "revision" | "version" | "generation"> & { version: number } = valid,
) {
  if (data.version !== 1) {
    throw new Error("样本版本不符");
  }
  const library: Library = {
    ...data,
    version: data.version,
    generation: "2b3bb053-94bc-4bb9-8c48-b079fb4219db",
    revision: 7,
  };
  const files = new Map([
    [bookDigest, book],
    [quizDigest, quiz],
  ]);
  return {
    load: vi.fn<LibraryStorage["load"]>().mockResolvedValue(library),
    readAsset: vi.fn<LibraryStorage["readAsset"]>(async (digest) => {
      const bytes = files.get(digest);
      if (!bytes) {
        throw new Error("样本缺少原件");
      }
      return bytes;
    }),
  };
}

function sharedBooks(count: number) {
  const [first] = valid.materials;
  if (!first) {
    throw new Error("样本缺少教材");
  }
  const materials = Array.from({ length: count }, (_, index) => ({
    ...first,
    id: index + 1,
    quiz: null,
  }));
  return backup({ version: 1, nextMaterialId: count + 1, materials });
}

beforeEach(() => {
  vi.stubGlobal("crypto", webcrypto);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("备份中的学习记录试读", () => {
  it("已清空的非初始资料库无需读取原件，完成后释放限时任务", async () => {
    vi.useFakeTimers();
    const source = backup({ ...valid, materials: [] });
    await expect(validateBackupContents(source)).resolves.toBeUndefined();
    expect(source.readAsset).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("按顺序试读两本共用原件的资料，接受正文末尾的 UTF-16 摘录", async () => {
    const source = backup();
    await expect(validateBackupContents(source)).resolves.toBeUndefined();
    expect(source.load).toHaveBeenCalledTimes(1);
    expect(source.readAsset.mock.calls).toEqual([
      [bookDigest],
      [quizDigest],
      [bookDigest],
      [quizDigest],
    ]);
  });

  it.each([
    ["第二本答了不存在的题", invalidQuestion, /题号或作答/],
    ["第二本笔记的摘录超过正文一个 UTF-16 单位", invalidRange, /笔记内容或摘录位置/],
  ] as const)("原件摘要正确但%s时整包拒绝", async (_reason, data, error) => {
    await expect(validateBackupContents(backup(data))).rejects.toThrow(error);
  });

  it("摘要字段不能把路径传给读取接口", async () => {
    const materials = valid.materials.map((item) => ({
      ...item,
      book: { ...item.book, digest: "../book.txt" },
    }));
    const source = backup({ ...valid, materials });
    await expect(validateBackupContents(source)).rejects.toThrow("摘要无效");
    expect(source.readAsset).not.toHaveBeenCalled();
  });

  it("再次读取共享原件时发现同名内容已经变化，停止后续试读", async () => {
    const source = backup();
    source.readAsset
      .mockResolvedValueOnce(book)
      .mockResolvedValueOnce(quiz)
      .mockResolvedValueOnce(new TextEncoder().encode("1.1 第一节\n字🌙"));
    await expect(validateBackupContents(source)).rejects.toThrow("摘要");
    expect(source.readAsset).toHaveBeenCalledTimes(3);
  });

  it("原件超时后立即拒绝，迟到的结果不能继续读取下一份文件", async () => {
    vi.useFakeTimers();
    const source = backup();
    const digest = vi.spyOn(crypto.subtle, "digest");
    let finish: (bytes: typeof book) => void = () => {
      throw new Error("未开始读取");
    };
    source.readAsset.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const result = expect(validateBackupContents(source)).rejects.toThrow("超时");
    await vi.advanceTimersByTimeAsync(120_000);
    await result;
    finish(book);
    await vi.advanceTimersByTimeAsync(0);
    expect(digest).not.toHaveBeenCalled();
    expect(source.readAsset).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("同步任务占满 120 秒时即使计时器尚未执行也停止试读", async () => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(0);
    const source = backup();
    source.readAsset.mockImplementationOnce(async () => {
      clock.mockReturnValue(120_000);
      return book;
    });
    await expect(validateBackupContents(source)).rejects.toThrow("超时");
    expect(source.readAsset).toHaveBeenCalledTimes(1);
  });

  it("资料数超过 2048 时不读取原件", async () => {
    const source = sharedBooks(2049);
    await expect(validateBackupContents(source)).rejects.toThrow("2048");
    expect(source.readAsset).not.toHaveBeenCalled();
  });

  it("2048 本共用 512 KiB 原件时允许核验摘要，多一个字节就超过 1 GiB", async () => {
    const boundary = sharedBooks(2048);
    boundary.readAsset.mockResolvedValueOnce(new Uint8Array(512 * 1024));
    await expect(validateBackupContents(boundary)).rejects.toThrow("摘要不符");
    const excessive = sharedBooks(2048);
    excessive.readAsset.mockResolvedValueOnce(new Uint8Array(512 * 1024 + 1));
    await expect(validateBackupContents(excessive)).rejects.toThrow("1 GiB");
    expect(excessive.readAsset).toHaveBeenCalledTimes(1);
  });

  it("128 MiB 的原件检查总预算，多一个字节时拒绝该文件", async () => {
    const bytes = new Uint8Array(128 * 1024 * 1024 + 1);
    const digest = vi.spyOn(crypto.subtle, "digest");
    const boundary = sharedBooks(9);
    boundary.readAsset.mockResolvedValueOnce(bytes.subarray(1));
    await expect(validateBackupContents(boundary)).rejects.toThrow("1 GiB");
    const excessive = sharedBooks(1);
    excessive.readAsset.mockResolvedValueOnce(bytes);
    await expect(validateBackupContents(excessive)).rejects.toThrow("128 MiB");
    expect(digest).not.toHaveBeenCalled();
  });
});
