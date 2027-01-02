import type { Textbook } from "@pageloop/reader";
import { describe, expect, it } from "vitest";
import { currentNote } from "../state/selectors";
import { useStudyStore } from "../state/study-store";
import { validateProgress } from "./material-progress";
import { encodeMaterial } from "./material-record";

const book: Textbook = {
  title: "扫描图册",
  format: "PDF",
  originalFile: new Blob(["PDF"]),
  sections: [{ title: "第 1 页", startLine: 1, body: "" }],
};
const area = { left: 500, top: 100, right: 9000, bottom: 4000 };
const image = { sectionIndex: 0, range: null, area, content: "" };
const whole = { sectionIndex: 0, range: null, content: "整页笔记" };
const progress = {
  selectedSectionIndex: 0,
  practice: { answers: {}, pages: {} },
  marks: {},
  notes: [image, whole],
};

describe("PDF 图片摘录", () => {
  it("无正文也能恢复图片摘录和同页的独立笔记", () => {
    const stored: unknown = progress;
    validateProgress(stored, book, []);
    expect(stored.notes).toEqual([image, whole]);
    expect(stored.notes).toBe(progress.notes);
  });

  it.each([
    ["重复", [image, image]],
    ["页码", [{ ...image, sectionIndex: 1 }]],
    ["零宽", [{ ...image, area: { ...area, left: area.right } }]],
    ["倒置", [{ ...image, area: { ...area, top: 9000 } }]],
    ["负数", [{ ...image, area: { ...area, top: -1 } }]],
    ["越界", [{ ...image, area: { ...area, bottom: 10001 } }]],
    ["非整数", [{ ...image, area: { ...area, right: 55.1 } }]],
    ["同时指定文字", [{ ...image, range: { start: 0, end: 1 } }]],
    ["多余属性", [{ ...image, area: { ...area, extra: true } }]],
    ["显式空值", [image, { ...whole, area: null }]],
  ])("拒绝非法的区域笔记，%s", (_why, notes) => {
    expect(() => validateProgress({ ...progress, notes }, book, [])).toThrow(/学习记录/);
  });

  it("拒绝旧版图片记录和非 PDF 的矩形", () => {
    expect(() => validateProgress({ ...progress, version: 2 }, book, [])).toThrow(/学习记录/);
    expect(() => validateProgress(progress, { ...book, format: "TXT" }, [])).toThrow(/学习记录/);
  });

  it("同一区域只更新一次，整页笔记和图片摘录使用相同的记录格式", async () => {
    const store = useStudyStore.getState();
    store.replaceBook(book, { fileName: "图册.pdf" });
    const active = () => {
      const selected = useStudyStore.getState().materials[0];
      if (!selected?.book) {
        throw new Error("没有读到图册");
      }
      return selected;
    };
    const encode = () => encodeMaterial(active(), async () => "a".repeat(64));
    store.saveNote(null, whole.content);
    expect((await encode()).progress).toEqual({ ...progress, notes: [whole] });
    store.saveNote(area, "");
    expect((await encode()).progress).toEqual(progress);
    store.saveNote({ ...area }, "图表");
    store.saveNote({ ...area, left: 0 }, "第二幅图");
    expect(active().notes).toHaveLength(3);
    expect(currentNote(active(), area)?.content).toBe("图表");
    expect(currentNote(active(), null)).toEqual(whole);
    store.removeMaterial(active().id);
  });
});
