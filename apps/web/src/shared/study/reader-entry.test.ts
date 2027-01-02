import { expect, expectTypeOf, it } from "vitest";
import { parseReaderEntry, type ReaderEntry, readingTarget } from "./reader-entry";

it("普通续读不指定面板，笔记和错题入口只在对应教材生效", () => {
  expect(readingTarget(7)).toEqual({ to: "/reader/7", state: null });
  const notes = readingTarget(7, { panel: "notes" });
  const mistakes = readingTarget(7, { panel: "mistakes" });
  expect(notes.state).toEqual({ materialId: 7, panel: "notes" });
  expect(mistakes.state).toEqual({ materialId: 7, panel: "mistakes" });
  expect(parseReaderEntry(notes.state, 7)).toEqual({ panel: "notes" });
  expect(parseReaderEntry(mistakes.state, 7)).toEqual({ panel: "mistakes" });
  expect(parseReaderEntry(notes.state, 8)).toBeUndefined();
  expect(parseReaderEntry(mistakes.state, 8)).toBeUndefined();
});

it("练习入口保留原题号，其他教材不能复用同一跳题请求", () => {
  const target = readingTarget(7, { panel: "practice", question: 12 });
  expect(target.to).toBe("/reader/7");
  expect(target.state).toEqual({ materialId: 7, panel: "practice", question: 12 });
  expect(parseReaderEntry(target.state, 7)).toEqual({ panel: "practice", question: 12 });
  expect(parseReaderEntry(target.state, 8)).toBeUndefined();
});

it("只有练习入口可以指定题号", () => {
  expectTypeOf<{ panel: "practice"; question: number }>().toExtend<ReaderEntry>();
  expectTypeOf<{ panel: "notes"; question: number }>().not.toExtend<ReaderEntry>();
  expectTypeOf<{ panel: "mistakes"; question: number }>().not.toExtend<ReaderEntry>();
});

it("忽略无关的历史状态和其他面板附带的题号", () => {
  expect(parseReaderEntry(null, 7)).toBeUndefined();
  expect(parseReaderEntry("notes", 7)).toBeUndefined();
  expect(parseReaderEntry({ question: 12 }, 7)).toBeUndefined();
  expect(parseReaderEntry({ panel: "notes" }, 7)).toBeUndefined();
  expect(parseReaderEntry({ materialId: 7, panel: "unknown" }, 7)).toBeUndefined();
  expect(parseReaderEntry({ materialId: 7, panel: "notes", question: 1 }, 7)).toEqual({
    panel: "notes",
  });
});

it("题号缺失或无效时只打开练习面板", () => {
  const state = { materialId: 7, panel: "practice" };
  expect(parseReaderEntry(state, 7)).toEqual({ panel: "practice" });
  expect(parseReaderEntry({ ...state, question: "12" }, 7)).toEqual({ panel: "practice" });
  expect(parseReaderEntry({ ...state, question: 0 }, 7)).toEqual({ panel: "practice" });
  expect(parseReaderEntry({ ...state, question: 1.5 }, 7)).toEqual({ panel: "practice" });
});

it("旧版浏览器历史记录仍能恢复对应教材的面板", () => {
  expect(parseReaderEntry({ notesFor: 7 }, 7)).toEqual({ panel: "notes" });
  expect(parseReaderEntry({ mistakesFor: 7 }, 7)).toEqual({ panel: "mistakes" });
  expect(parseReaderEntry({ practiceFor: 7, question: 12 }, 7)).toEqual({
    panel: "practice",
    question: 12,
  });
  expect(parseReaderEntry({ notesFor: 7 }, 8)).toBeUndefined();
  expect(parseReaderEntry({ mistakesFor: 7 }, 8)).toBeUndefined();
  expect(parseReaderEntry({ practiceFor: 7, question: 12 }, 8)).toBeUndefined();
  expect(parseReaderEntry({ practiceFor: 7 }, 7)).toEqual({ panel: "practice" });
  expect(parseReaderEntry({ practiceFor: 7, question: "12" }, 7)).toEqual({ panel: "practice" });
  expect(parseReaderEntry({ practiceFor: 7, question: 0 }, 7)).toEqual({ panel: "practice" });
  expect(parseReaderEntry({ practiceFor: 7, question: 1.5 }, 7)).toEqual({ panel: "practice" });
});
