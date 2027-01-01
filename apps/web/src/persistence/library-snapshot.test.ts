import { createHash } from "node:crypto";
import type { LibrarySource, StoredMaterial } from "@pageloop/storage";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readSnapshot } from "./library-snapshot";

const text = "1.1 路由\n第一节正文\n1.2 交换\n第二节正文";
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const book = { fileName: "甲.txt", digest: digest(text) };
const first = {
  id: 4,
  materialName: "第一份",
  book,
  quiz: null,
  progress: {
    selectedSectionIndex: 0,
    practice: { answers: {}, pages: {} },
    marks: {},
    notes: [],
  },
} satisfies StoredMaterial;
const second = {
  ...first,
  id: 2,
  materialName: "第二份",
  book: { ...book, fileName: "乙.TXT" },
  progress: {
    ...first.progress,
    selectedSectionIndex: 1,
    notes: [{ content: "乙的笔记", sectionIndex: 1, range: null }],
  },
};

function library(materials: StoredMaterial[], files = [text]) {
  const assets = new Map(files.map((value) => [digest(value), new TextEncoder().encode(value)]));
  return {
    load: vi.fn<LibrarySource["load"]>().mockResolvedValue({
      version: 1,
      generation: "491b45c6-3d01-44b0-8cd8-6cae24b1ea6f",
      revision: 5,
      nextMaterialId: 5,
      materials,
    }),
    readAsset: vi.fn<LibrarySource["readAsset"]>(async (key) => {
      const bytes = assets.get(key);
      if (!bytes) {
        throw new Error("原件缺失");
      }
      return bytes;
    }),
  };
}

afterEach(() => vi.restoreAllMocks());

describe("启动恢复共享原件", () => {
  it("同一快照只解析一次，按各自的文件名回退标题并逐份恢复学习记录", async () => {
    const source = library([first, second]);
    const reads = vi.spyOn(File.prototype, "arrayBuffer");
    const { state } = await readSnapshot(source);
    expect(source.readAsset).toHaveBeenCalledTimes(1);
    expect(reads).not.toHaveBeenCalled();
    const [a, b] = state.materials;
    expect(a).toMatchObject({
      id: 4,
      bookFileName: "甲.txt",
      book: { title: "甲" },
      selectedSectionIndex: 0,
      notes: [],
    });
    expect(b).toMatchObject({
      id: 2,
      bookFileName: "乙.TXT",
      book: { title: "乙" },
      selectedSectionIndex: 1,
      notes: [{ content: "乙的笔记" }],
    });
    expect(a?.book.originalFile).toBe(b?.book.originalFile);
    expect(a?.book.sections).toBe(b?.book.sections);
    expect(a?.practice).not.toBe(b?.practice);
    expect(a?.marks).not.toBe(b?.marks);
    const reopened = await readSnapshot(source);
    expect(source.readAsset).toHaveBeenCalledTimes(2);
    expect(reopened.state.materials[0]?.book.sections).not.toBe(a?.book.sections);
    expect(reads).not.toHaveBeenCalled();
  });

  it("直接解码题库字节，保留原文的 BOM 并按教材匹配小节", async () => {
    const quiz = `\uFEFF${JSON.stringify({
      questions: [{ section: "1.2 交换", prompt: "问题", referenceAnswer: "答案" }],
    })}`;
    const source = library(
      [{ ...first, quiz: { fileName: "甲.json", digest: digest(quiz) } }],
      [text, quiz],
    );
    const reads = vi.spyOn(File.prototype, "arrayBuffer");
    const { state } = await readSnapshot(source);
    expect(state.materials[0]?.quiz).toMatchObject({
      fileName: "甲.json",
      source: quiz,
      questions: [{ sectionStartLine: 3 }],
    });
    expect(reads).not.toHaveBeenCalled();
  });

  it("教材原文的标题和第一份文件同名时，复用原文标题，同名不同摘要仍分别解析", async () => {
    const titled = `甲\n${text}`;
    const shared = { ...book, digest: digest(titled) };
    const source = library(
      [
        { ...first, book: shared },
        { ...second, book: { ...shared, fileName: "乙.txt" } },
        { ...first, id: 3 },
      ],
      [text, titled],
    );
    const { state } = await readSnapshot(source);
    expect(
      state.materials.map(({ book: item }) => [item.title, item.sections[0]?.startLine]),
    ).toEqual([
      ["甲", 2],
      ["甲", 2],
      ["甲", 1],
    ]);
    expect(source.readAsset).toHaveBeenCalledTimes(2);
  });

  it.each(["伪装.docx", "不支持.zip"])("摘要相同也不能跳过 %s 的格式检查", async (fileName) => {
    const source = library([first, { ...second, book: { ...book, fileName } }]);
    await expect(readSnapshot(source)).rejects.toThrow(/DOCX/);
  });

  it("第二份记录的小节越界时拒绝整库", async () => {
    const source = library([
      first,
      { ...second, progress: { ...second.progress, selectedSectionIndex: 2 } },
    ]);
    await expect(readSnapshot(source)).rejects.toThrow(/学习记录/);
  });

  it("第二份资料仍须单独核对配套题库", async () => {
    const quiz = JSON.stringify({
      questions: [{ section: "3.1 不存在", prompt: "问题", referenceAnswer: "答案" }],
    });
    const source = library(
      [first, { ...second, quiz: { fileName: "乙.json", digest: digest(quiz) } }],
      [text, quiz],
    );
    await expect(readSnapshot(source)).rejects.toThrow(/3.1 不存在/);
  });
});
