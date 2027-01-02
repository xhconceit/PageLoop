import { createHash } from "node:crypto";
import type { LibrarySource, StoredMaterial } from "@pageloop/storage";
import { afterEach, assert, describe, expect, it, vi } from "vitest";
import { catalogInfo } from "../../shared/materials/material-label";
import type { StudyData } from "../state/material";
import { readSnapshot } from "./library-snapshot";
import { prepareSave } from "./prepare-save";

const text = "1.1 路由\n第一节正文\n1.2 交换\n第二节正文";
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const book = { fileName: "甲.txt", digest: digest(text) };
const first = {
  id: 4,
  materialName: "第一份",
  info: {
    title: "甲",
    author: "",
    format: "TXT",
    sectionCount: 2,
    sectionTitle: "1.1 路由",
    questionCount: 0,
    questionTypes: "",
    independentCount: 0,
    currentQuestion: 0,
  },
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
  info: { ...first.info, title: "乙", sectionTitle: "1.2 交换" },
  book: { ...book, fileName: "乙.TXT" },
  progress: {
    selectedSectionIndex: 1,
    practice: { answers: {}, pages: {} },
    marks: {},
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

function entry(state: StudyData, index = 0) {
  const item = state.materials[index];
  assert(item && !item.book);
  return item;
}

function openAll(state: StudyData) {
  return Promise.all(state.materials.map((_, index) => entry(state, index).load()));
}

describe("按需打开资料", () => {
  it("并发打开同一原件只解析一次，按各自的文件名回退标题并逐份恢复学习记录", async () => {
    const source = library([first, second]);
    const reads = vi.spyOn(File.prototype, "arrayBuffer");
    const { state } = await readSnapshot(source);
    expect(source.readAsset).not.toHaveBeenCalled();
    expect(state.materials[1]).toMatchObject({
      book: null,
      selectedSectionIndex: 1,
      notes: [{ content: "乙的笔记" }],
    });
    const [a, b] = await openAll(state);
    expect(source.readAsset).toHaveBeenCalledTimes(1);
    expect(reads).not.toHaveBeenCalled();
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
    expect(a?.practice).toBe(first.progress.practice);
    expect(b?.practice).toBe(second.progress.practice);
    expect(a?.marks).toBe(first.progress.marks);
    expect(b?.marks).toBe(second.progress.marks);
    const reopened = await readSnapshot(source);
    const again = await entry(reopened.state).load();
    expect(source.readAsset).toHaveBeenCalledTimes(2);
    expect(again.book.sections).not.toBe(a?.book.sections);
    expect(reads).not.toHaveBeenCalled();
  });

  it("只读预览不占用阅读页加载结果，正式打开同一条目不会产生保存请求", async () => {
    const saved = await readSnapshot(library([first]));
    const item = entry(saved.state);
    const preview = await item.preview(new AbortController().signal);
    expect(item.loaded()).toBeUndefined();
    const opened = await item.load();
    expect(opened).not.toBe(preview);
    expect(item.loaded()).toBe(opened);
    const state = { ...saved.state, materials: [opened] };
    expect(await prepareSave(saved, state, new Set())).toBeNull();
  });

  it("清单、打开教材和滚动保存共用已校验的学习记录，编辑不改变原快照", async () => {
    const quiz = JSON.stringify({
      questions: [{ section: "1.1 路由", prompt: "问题", referenceAnswer: "答案" }],
    });
    const progress = {
      selectedSectionIndex: 0,
      readingPosition: { top: 30, left: 0 },
      practice: {
        pages: { 1: 1 },
        answers: { 1: { draft: "未提交", submitted: null, result: null, retrying: false } },
      },
      marks: { 0: { highlight: [{ start: 0, end: 1 }], underline: [] } },
      notes: [{ sectionIndex: 0, range: null, content: "原笔记" }],
    };
    const record = {
      ...first,
      progress,
      quiz: { fileName: "甲.json", digest: digest(quiz) },
      info: { ...first.info, questionTypes: "简答", questionCount: 1, currentQuestion: 1 },
    };
    const saved = await readSnapshot(library([record], [text, quiz]));
    const item = entry(saved.state);
    expect(item.practice.answers).toBe(progress.practice.answers);
    const opened = await item.load();
    for (const material of [item, opened]) {
      expect(material.practice).toBe(progress.practice);
      expect(material.marks).toBe(progress.marks);
      expect(material.notes).toBe(progress.notes);
      expect(material.readingPosition).toBe(progress.readingPosition);
    }
    const scrolled = { ...opened, readingPosition: { top: 60, left: 0 } };
    const batch = await prepareSave(saved, { ...saved.state, materials: [scrolled] }, new Set());
    expect(batch?.request.upserts[0]?.progress).toEqual({
      ...progress,
      readingPosition: scrolled.readingPosition,
    });
    expect(item.readingPosition?.top).toBe(30);
  });

  it("清单里的展示文案不影响打开，阅读时使用原件中的标题和题目", async () => {
    const quiz = JSON.stringify({
      questions: [{ section: "1.1 路由", prompt: "问题", referenceAnswer: "答案" }],
    });
    const source = library(
      [
        {
          ...first,
          info: {
            ...first.info,
            title: "甲的显示名",
            author: "作者显示名",
            sectionTitle: "路由",
            questionTypes: "简答题",
            questionCount: 1,
            currentQuestion: 1,
          },
          quiz: { fileName: "甲.json", digest: digest(quiz) },
        },
      ],
      [text, quiz],
    );
    const saved = await readSnapshot(source);
    const material = await entry(saved.state).load();
    expect(material.book.title).toBe("甲");
    expect(material.book.sections[0]?.title).toBe("1.1 路由");
    expect(material.quiz?.questions[0]?.prompt).toBe("问题");
    expect(
      await prepareSave(saved, { ...saved.state, materials: [material] }, new Set()),
    ).toBeNull();
  });

  it("返回列表和只保存滚动位置时复用题库分组，切题后仍显示原题号", async () => {
    const quiz = JSON.stringify({
      questions: ["1.1 路由", "课后练习", "1.1 路由"].map((section) => ({
        section,
        prompt: "问题",
        referenceAnswer: "答案",
      })),
    });
    const record = {
      ...first,
      quiz: { fileName: "甲.json", digest: digest(quiz) },
      info: {
        ...first.info,
        questionTypes: "简答",
        questionCount: 3,
        independentCount: 1,
        currentQuestion: 1,
      },
      progress: {
        ...first.progress,
        practice: { ...first.progress.practice, independent: { activeGroup: null, pages: {} } },
      },
    };
    const saved = await readSnapshot(library([record], [text, quiz]));
    const material = await entry(saved.state).load();
    assert(material.quiz);
    const questions = material.quiz.questions;
    const unrelated = questions[1];
    const read = vi.fn(() => unrelated);
    Object.defineProperty(questions, 1, { get: read });

    expect(catalogInfo(material)).toEqual(record.info);
    const scrolled = { ...material, readingPosition: { top: 50, left: 0 } };
    const batch = await prepareSave(saved, { ...saved.state, materials: [scrolled] }, new Set());
    expect(batch?.request.upserts[0]?.info).toEqual(record.info);
    expect(read).not.toHaveBeenCalled();
    const practice = { ...material.practice, pages: { 1: 2 } };
    expect(catalogInfo({ ...material, practice }).currentQuestion).toBe(3);
    const independent = { activeGroup: 2, pages: {} };
    expect(
      catalogInfo({ ...material, practice: { ...practice, independent } }).currentQuestion,
    ).toBe(2);
  });

  it("移除一份资料后仍可从其余引用打开同一原件，沿用各自的书名与进度", async () => {
    const source = library([first, second]);
    const saved = await readSnapshot(source);
    const original = await entry(saved.state).load();
    const next = await prepareSave(
      saved,
      { ...saved.state, materials: [entry(saved.state, 1)], lastRemovedId: first.id },
      new Set([first.id]),
    );
    assert(next);
    expect(next.request.removedIds).toEqual([first.id]);
    const retained = await entry(next.state).load();
    expect(retained.book.originalFile).not.toBe(original.book.originalFile);
    expect(retained.book.sections).toEqual(original.book.sections);
    expect(retained.book.title).toBe("乙");
    expect(retained.selectedSectionIndex).toBe(1);
    expect(source.readAsset).toHaveBeenCalledTimes(2);
  });

  it("教材还在读取时离开，旧请求不再读取配套题库，新请求仍能打开", async () => {
    const quiz = JSON.stringify({
      questions: [{ section: "1.1 路由", prompt: "问题", referenceAnswer: "答案" }],
    });
    const source = library(
      [
        {
          ...first,
          info: { ...first.info, questionTypes: "简答", questionCount: 1, currentQuestion: 1 },
          quiz: { fileName: "题库.json", digest: digest(quiz) },
        },
      ],
      [text, quiz],
    );
    const item = entry((await readSnapshot(source)).state);
    const stale = item.load();
    item.release();
    const fresh = item.load();
    const [old, current] = await Promise.allSettled([stale, fresh]);
    expect(source.readAsset.mock.calls.filter(([key]) => key === digest(quiz))).toHaveLength(1);
    expect(old).toMatchObject({ status: "rejected", reason: { name: "AbortError" } });
    expect(current).toMatchObject({ status: "fulfilled", value: { id: first.id } });
    expect(item.loaded()?.quiz?.questions).toHaveLength(1);
  });

  it("直接解码题库字节，保留原文的 BOM 并按教材匹配小节", async () => {
    const quiz = `\uFEFF${JSON.stringify({
      questions: [{ section: "1.2 交换", prompt: "问题", referenceAnswer: "答案" }],
    })}`;
    const source = library(
      [
        {
          ...first,
          info: { ...first.info, questionTypes: "简答", questionCount: 1 },
          quiz: { fileName: "甲.json", digest: digest(quiz) },
        },
      ],
      [text, quiz],
    );
    const reads = vi.spyOn(File.prototype, "arrayBuffer");
    const { state } = await readSnapshot(source);
    expect(source.readAsset).not.toHaveBeenCalled();
    const item = entry(state);
    const [a, b] = await Promise.all([item.load(), item.load()]);
    expect(a).toBe(b);
    expect(await item.load()).toBe(a);
    expect(source.readAsset).toHaveBeenCalledTimes(2);
    expect(a.quiz).toMatchObject({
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
        {
          ...second,
          info: { ...second.info, title: "甲" },
          book: { ...shared, fileName: "乙.txt" },
        },
        { ...first, id: 3 },
      ],
      [text, titled],
    );
    const { state } = await readSnapshot(source);
    expect(
      (await openAll(state)).map(({ book: item }) => [item.title, item.sections[0]?.startLine]),
    ).toEqual([
      ["甲", 2],
      ["甲", 2],
      ["甲", 1],
    ]);
    expect(source.readAsset).toHaveBeenCalledTimes(2);
  });

  it.each(["伪装.docx", "不支持.zip"])("摘要相同也不能跳过 %s 的格式检查", async (fileName) => {
    const source = library([first, { ...second, book: { ...book, fileName } }]);
    const { state } = await readSnapshot(source);
    await entry(state).load();
    await expect(entry(state, 1).load()).rejects.toThrow(/DOCX/);
  });

  it("打开时才核对实际小节范围，单本记录越界不影响其他教材", async () => {
    const source = library([
      first,
      {
        ...second,
        info: { ...second.info, sectionCount: 3, sectionTitle: "1.3 其他" },
        progress: { ...second.progress, selectedSectionIndex: 2 },
      },
    ]);
    const { state } = await readSnapshot(source);
    await expect(entry(state, 1).load()).rejects.toThrow(/学习记录/);
    await expect(entry(state).load()).resolves.toMatchObject({ id: first.id });
  });

  it("第二份资料仍须单独核对配套题库", async () => {
    const quiz = JSON.stringify({
      questions: [{ section: "3.1 不存在", prompt: "问题", referenceAnswer: "答案" }],
    });
    const source = library(
      [
        first,
        {
          ...second,
          info: { ...second.info, questionTypes: "简答", questionCount: 1, currentQuestion: 1 },
          quiz: { fileName: "乙.json", digest: digest(quiz) },
        },
      ],
      [text, quiz],
    );
    const { state } = await readSnapshot(source);
    await expect(entry(state, 1).load()).rejects.toThrow(/3.1 不存在/);
    await expect(entry(state).load()).resolves.toMatchObject({ id: first.id });
  });

  it("单本读取失败允许重试，只改另一份时保留未打开的原始记录", async () => {
    const source = library([first, second]);
    const saved = await readSnapshot(source);
    source.readAsset.mockRejectedValueOnce(new Error("读取失败"));
    const other = entry(saved.state, 1);
    await expect(other.load()).rejects.toThrow("读取失败");
    const opened = await entry(saved.state).load();
    const materials = [{ ...opened, selectedSectionIndex: 1 }, other];
    const batch = await prepareSave(saved, { ...saved.state, materials }, new Set());
    expect(batch?.request.upserts).toMatchObject([
      { id: first.id, info: { sectionTitle: "1.2 交换" } },
    ]);
    expect(batch?.materials[1]).toBe(second);
    expect(other.loaded()).toBeUndefined();
    expect(source.readAsset).toHaveBeenCalledTimes(2);
    await expect(other.load()).resolves.toMatchObject({ id: second.id });
  });

  it.each([{ sectionCount: 3 }, { format: "PDF" }])(
    "打开时拒绝与教材结构不符的清单 %o",
    async (patch) => {
      const source = library([{ ...first, info: { ...first.info, ...patch } }]);
      const { state } = await readSnapshot(source);
      const item = entry(state);
      await expect(item.load()).rejects.toThrow(/清单不符/);
      expect(item.loaded()).toBeUndefined();
    },
  );

  it("缺少清单信息或记录结构损坏时停止启动，不读原件", async () => {
    for (const broken of [
      { ...first, info: undefined },
      { ...first, progress: { ...first.progress, practice: null } },
    ]) {
      const source = library([broken]);
      await expect(readSnapshot(source)).rejects.toThrow(/清单|学习记录/);
      expect(source.readAsset).not.toHaveBeenCalled();
    }
  });
});
