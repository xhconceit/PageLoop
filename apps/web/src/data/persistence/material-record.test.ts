import { updateAnswer } from "@pageloop/quiz/practice";
import type { StoredMaterial } from "@pageloop/storage";
import { describe, expect, it, vi } from "vitest";
import bookSource from "../../../../../examples/路由选择入门.txt?raw";
import quizSource from "../../../../../examples/路由选择入门-混合题库.json?raw";
import { readQuiz } from "../../shared/materials/read-quiz";
import { encodeMaterial, restoreMaterial } from "./material-record";

const bookDigest = "a".repeat(64);
const quizDigest = "b".repeat(64);
const record = {
  id: 12,
  materialName: "网络课程",
  info: {
    title: "路由选择入门",
    author: "",
    format: "TXT",
    sectionCount: 2,
    sectionTitle: "1.2 最长前缀匹配",
    questionCount: 5,
    questionTypes: "单选 / 多选 / 填空 / 简答 / 论述",
    independentCount: 0,
    currentQuestion: 3,
  },
  book: { fileName: "课程.txt", digest: bookDigest },
  quiz: { fileName: "混合题库.json", digest: quizDigest },
  progress: {
    selectedSectionIndex: 1,
    marks: { 0: { highlight: [{ start: 2, end: 5 }], underline: [] } },
    notes: [
      { sectionIndex: 1, range: null, content: "整节笔记" },
      { sectionIndex: 0, range: { start: 2, end: 5 }, content: "摘录" },
    ],
    practice: {
      pages: { 7: 2 },
      answers: {
        1: { draft: [], submitted: ["B"], result: "correct", retrying: false },
        2: {
          draft: ["A", "C"],
          submitted: ["A"],
          result: "incorrect",
          retrying: true,
          history: [{ round: 1, submitted: ["B"], result: "incorrect" }],
        },
        3: { draft: ["最长匹配", ""], submitted: null, result: null, retrying: false },
        4: { draft: "", submitted: "  自评原文\n", result: "incorrect", retrying: false },
        5: { draft: "", submitted: "待自评", result: null, retrying: false },
      },
    },
  },
} satisfies StoredMaterial;

async function readAsset(digest: string) {
  return new TextEncoder().encode(digest === bookDigest ? bookSource : quizSource);
}

describe("按教材保存和恢复", () => {
  it("导入、重开和写入都拒绝含未支持字段的题库原文", async () => {
    const source = quizSource.replace("{", '{"title":"旧版",');
    const file = new File([source], record.quiz.fileName);
    const original = await restoreMaterial(record, readAsset);
    const readOld = async (digest: string) =>
      digest === bookDigest ? readAsset(digest) : new TextEncoder().encode(source);
    await expect(readQuiz(file, original.book)).rejects.toThrow("title");
    await expect(restoreMaterial(record, readOld)).rejects.toThrow("title");
    if (!original.quiz) {
      throw new Error("样例缺少题库");
    }
    const asset = vi.fn(async () => quizDigest);
    const changed = { ...original, quiz: { ...original.quiz, source } };
    await expect(encodeMaterial(changed, asset)).rejects.toThrow("title");
    expect(asset).not.toHaveBeenCalled();
  });

  it("写入前按题库原文复核题目，不能只信任已经解析的对象", async () => {
    const material = await restoreMaterial(record, readAsset);
    if (!material.quiz) {
      throw new Error("样例缺少题库");
    }
    const source = quizSource.replace("默认路由转发", "另一份答案");
    const changed = { ...material, quiz: { ...material.quiz, source } };
    const asset = vi.fn(async () => quizDigest);
    await expect(encodeMaterial(changed, asset)).rejects.toThrow(/题库原文/);
    expect(asset).not.toHaveBeenCalled();
  });

  it("节内位置往返不覆盖作答或重传教材", async () => {
    const progress = { ...record.progress, readingPosition: { left: 0, top: 621300 } };
    const saved = { ...record, progress };
    const material = await restoreMaterial(saved, readAsset);
    expect(material).toMatchObject({ readingPosition: progress.readingPosition });
    const asset = vi.fn(async (_blob: Blob) => bookDigest);
    expect(await encodeMaterial(material, asset, { material, record: saved })).toEqual(saved);
    expect(asset).not.toHaveBeenCalled();
  });

  it("从原文件重建各题与小节的关联，往返保留标注、笔记、草稿、自评和历史", async () => {
    const material = await restoreMaterial(record, readAsset);
    expect(material.book.sections[1]?.title).toBe("1.2 最长前缀匹配");
    expect(material.quiz?.questions[2]).toMatchObject({ number: 3, sectionStartLine: 7 });
    expect(material.quiz?.source).toBe(quizSource);
    expect(material.practice).toEqual(record.progress.practice);
    expect(material.notes).toEqual(record.progress.notes);
    expect(material.marks).toEqual(record.progress.marks);
    const files = new Map<string, string>();
    const encoded = await encodeMaterial(material, async (blob) => {
      const source = await blob.text();
      const digest = source === bookSource ? bookDigest : quizDigest;
      files.set(digest, source);
      return digest;
    });
    expect(files.get(bookDigest)).toBe(bookSource);
    expect(files.get(quizDigest)).toBe(quizSource);
    expect(encoded).toEqual(record);
  });

  it("仅进度变化时不重读原件，换题库只写新题库并清空原练习", async () => {
    const material = await restoreMaterial(record, readAsset);
    const previous = { material, record };
    const asset = vi.fn(async (_blob: Blob) => "c".repeat(64));
    const saved = await encodeMaterial({ ...material, selectedSectionIndex: 0 }, asset, previous);
    expect(saved.progress).toMatchObject({ selectedSectionIndex: 0 });
    expect(asset).not.toHaveBeenCalled();
    const next = new File(
      [quizSource.replace("默认路由转发", "默认路由进行转发")],
      record.quiz.fileName,
    );
    const quiz = await readQuiz(next, material.book);
    const practice = { pages: {}, answers: {} };
    const updated = await encodeMaterial({ ...material, quiz, practice }, asset, previous);
    expect(asset).toHaveBeenCalledTimes(1);
    expect(updated.quiz?.digest).toBe("c".repeat(64));
    expect(updated.progress).toEqual({ ...record.progress, practice });
  });

  it("无题库教材的文字偏移使用 UTF-16，整节与摘录笔记可并存", async () => {
    const material = await restoreMaterial(
      {
        ...record,
        quiz: null,
        progress: {
          ...record.progress,
          selectedSectionIndex: 0,
          marks: {},
          notes: [
            { sectionIndex: 0, range: { start: 1, end: 3 }, content: "表情" },
            { sectionIndex: 0, range: null, content: "全部" },
          ],
          practice: { pages: {}, answers: {} },
        },
      },
      async () => new TextEncoder().encode("1.1 第一节\n字🌟"),
    );
    expect(material.quiz).toBeNull();
    expect(material.notes[0]?.range).toEqual({ start: 1, end: 3 });
  });

  it("填空重答延续上轮锁定的原文，全部答对后还可重新练习", async () => {
    const material = await restoreMaterial(record, readAsset);
    const question = material.quiz?.questions[2];
    if (question?.type !== "fill_blank") {
      throw new Error("缺少样例填空题");
    }
    const draft = updateAnswer(question, undefined, { type: "edit", draft: [" 最长匹配 ", "/16"] });
    const first = updateAnswer(question, draft, { type: "submit" });
    const retry = updateAnswer(question, first, { type: "retry" });
    const fix = updateAnswer(question, retry, { type: "edit", draft: ["", "/24"] });
    const correct = updateAnswer(question, fix, { type: "submit" });
    const again = updateAnswer(question, correct, { type: "retry" });
    const next = updateAnswer(question, again, { type: "edit", draft: ["新答案", ""] });
    if (!next) {
      throw new Error("缺少重答草稿");
    }
    const practice = { ...material.practice, answers: { 3: next } };
    const saved = await encodeMaterial({ ...material, practice }, async () => bookDigest, {
      material,
      record,
    });
    const restored = await restoreMaterial(saved, readAsset);
    expect(restored.practice.answers[3]).toEqual({
      submitted: [" 最长匹配 ", "/24"],
      result: "correct",
      retrying: true,
      draft: ["新答案", ""],
      history: [{ round: 1, submitted: [" 最长匹配 ", "/16"], result: "incorrect" }],
    });
  });

  it("教材原件错误或题库已无法匹配时拒绝恢复", async () => {
    await expect(restoreMaterial(record, async () => new Uint8Array())).rejects.toThrow(
      /教材文件为空/,
    );
    await expect(
      restoreMaterial(record, async (digest) => {
        if (digest === bookDigest) {
          return new TextEncoder().encode("1.1 另一教材\n正文");
        }
        return readAsset(digest);
      }),
    ).rejects.toThrow(/找不到小节/);
  });

  it("缺少真实原件时拒绝保存，不能把提取的局部内容当成原文件", async () => {
    const material = await restoreMaterial(record, readAsset);
    const asset = vi.fn(async (_blob: Blob) => bookDigest);
    const { title, sections } = material.book;
    await expect(encodeMaterial({ ...material, book: { title, sections } }, asset)).rejects.toThrow(
      /教材原件/,
    );
    expect(asset).not.toHaveBeenCalled();
    const quiz = { fileName: record.quiz.fileName, questions: material.quiz?.questions ?? [] };
    await expect(
      encodeMaterial({ ...material, quiz }, asset, { material, record }),
    ).rejects.toThrow(/题库源文件/);
    expect(asset).not.toHaveBeenCalled();
  });

  it("提交前阻止错误的学习记录替换可以恢复的旧版本", async () => {
    const material = await restoreMaterial(record, readAsset);
    const asset = vi.fn(async (_blob: Blob) => bookDigest);
    const invalid = { ...material, selectedSectionIndex: material.book.sections.length };
    await expect(encodeMaterial(invalid, asset, { material, record })).rejects.toThrow("阅读位置");
    expect(asset).not.toHaveBeenCalled();
  });
});

describe("独立章节学习记录", () => {
  const source = quizSource.replaceAll("1.2 最长前缀匹配", "上册 · 网络及信息安全知识点总结");
  const read = async (digest: string) =>
    new TextEncoder().encode(digest === bookDigest ? bookSource : source);
  const independent = { activeGroup: 2, pages: { 2: 3 } };
  const practice = { ...record.progress.practice, pages: { 3: 1 }, independent };
  const progress = { ...record.progress, practice };
  const info = { ...record.info, currentQuestion: 4, independentCount: 4 };

  it("重建自定义章节、教材内题序与原题号作答，再次保存保持一致", async () => {
    const saved = { ...record, info, progress };
    const material = await restoreMaterial(saved, read);
    expect(material.quiz?.questions[3]).toMatchObject({ sectionStartLine: null, groupNumber: 2 });
    expect(material.practice).toEqual(practice);
    expect(material.selectedSectionIndex).toBe(1);
    expect(
      await encodeMaterial(material, async (blob) =>
        (await blob.text()) === bookSource ? bookDigest : quizDigest,
      ),
    ).toEqual(saved);
  });

  it("独立练习可以和节内位置一起保存，缺少独立进度时仍严格匹配教材", async () => {
    const saved = {
      ...record,
      info,
      progress: { ...progress, readingPosition: { left: 0, top: 8 } },
    };
    const material = await restoreMaterial(saved, read);
    expect(
      await encodeMaterial(material, async () => bookDigest, { material, record: saved }),
    ).toEqual(saved);
    await expect(restoreMaterial(record, read)).rejects.toThrow(/小节|章节|匹配/);
    await expect(
      restoreMaterial({ ...record, progress: { ...progress, version: 3 } }, read),
    ).rejects.toThrow(/学习记录/);
  });

  it.each([
    ["题库章节不存在", { ...independent, activeGroup: 4 }],
    ["题库章节页码越界", { ...independent, pages: { 2: 5 } }],
    ["把教材起始行当作题库章节", { ...independent, pages: { 3: 1 } }],
    ["未指定当前章节", { pages: {} }],
  ])("拒绝%s", async (_name, invalid) => {
    const bad = { ...progress, practice: { ...practice, independent: invalid } };
    await expect(restoreMaterial({ ...record, progress: bad }, read)).rejects.toThrow(/学习记录/);
  });

  it("全是独立题目时不允许恢复到跟随教材的位置", async () => {
    const bad = {
      ...progress,
      practice: { pages: {}, answers: {}, independent: { activeGroup: null, pages: {} } },
    };
    const all = source.replaceAll("1.1 默认路由", "序言");
    await expect(
      restoreMaterial({ ...record, progress: bad }, async (digest) =>
        new TextEncoder().encode(digest === bookDigest ? bookSource : all),
      ),
    ).rejects.toThrow(/学习记录/);
  });
});

describe("拒绝不完整或错位的学习记录", () => {
  const { progress } = record;
  const { answers } = progress.practice;

  it.each([
    ["带旧版标记的普通记录", { version: 1 }],
    ["带旧版标记的节内位置", { version: 4, readingPosition: { left: 0, top: 8 } }],
    ["节内位置为零", { readingPosition: { left: 0, top: 0 } }],
    ["节内位置为空", { readingPosition: null }],
    ["滚动位置越界", { readingPosition: { left: 0, top: 1000001 } }],
    ["横向位置为负", { readingPosition: { left: -1, top: 8 } }],
    ["滚动位置字段不完整", { readingPosition: { top: 8 } }],
    ["滚动位置含未知字段", { readingPosition: { left: 0, top: 8, x: 1 } }],
    ["小节越界", { selectedSectionIndex: 2 }],
    ["无此小节", { practice: { pages: { 2: 1 }, answers } }],
    ["节内页码越界", { practice: { pages: { 3: 2 }, answers } }],
    ["下划线缺失", { marks: { 0: { highlight: [] } } }],
    [
      "标注相交",
      {
        marks: {
          0: {
            highlight: [
              { start: 0, end: 2 },
              { start: 1, end: 4 },
            ],
            underline: [],
          },
        },
      },
    ],
    [
      "摘录越界",
      { notes: [{ sectionIndex: 1, content: "旧笔记", range: { start: 1, end: 120 } }] },
    ],
    ["相同位置重复笔记", { notes: [progress.notes[0], progress.notes[0]] }],
  ] as const)("%s", async (_reason, patch) => {
    await expect(
      restoreMaterial({ ...record, progress: { ...progress, ...patch } }, readAsset),
    ).rejects.toThrow(/学习记录/);
  });

  it.each([
    ["不存在的题号", { 7: answers[1] }],
    ["题号含前置零", { "01": answers[1] }],
    ["客观题结果与实际提交不符", { 1: { ...answers[1], result: "incorrect" } }],
    ["无此选项", { 2: { ...answers[2], draft: ["Z"] } }],
    ["填空草稿缺一空", { 3: { ...answers[3], draft: ["漏答"] } }],
    [
      "历史中锁定的空在下一次提交被改写",
      {
        3: {
          history: [{ round: 1, submitted: ["最长匹配", "/16"], result: "incorrect" }],
          draft: [],
          submitted: ["最长前缀匹配", "/24"],
          result: "correct",
          retrying: false,
        },
      },
    ],
    [
      "两轮历史之间锁定的空被改写",
      {
        3: {
          history: [
            { round: 1, submitted: ["最长匹配", "/16"], result: "incorrect" },
            { round: 2, submitted: ["错误", "/16"], result: "incorrect" },
          ],
          draft: [],
          submitted: ["最长匹配", "/24"],
          result: "correct",
          retrying: false,
        },
      },
    ],
    [
      "重答时改动锁定的空",
      {
        3: {
          submitted: ["最长匹配", "错"],
          result: "incorrect",
          retrying: true,
          draft: ["被改写", ""],
        },
      },
    ],
    ["主观题类型不符", { 4: answers[1] }],
    ["提交后非法保留草稿", { 5: { ...answers[5], draft: "异常内容" } }],
    ["无提交记录却处于重答", { 3: { ...answers[3], retrying: true } }],
    [
      "历史轮次错误",
      { 2: { ...answers[2], history: [{ round: 2, submitted: ["B"], result: "incorrect" }] } },
    ],
    [
      "历史答案错误",
      { 2: { ...answers[2], history: [{ round: 1, submitted: ["A", "C"], result: "incorrect" }] } },
    ],
  ] as const)("%s", async (_reason, invalidAnswers) => {
    const practice = { pages: {}, answers: invalidAnswers };
    await expect(
      restoreMaterial({ ...record, progress: { ...progress, practice } }, readAsset),
    ).rejects.toThrow(/学习记录/);
  });
});
