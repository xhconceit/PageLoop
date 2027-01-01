import { expect, it } from "vitest";
import { parseReaderEntry, readingTarget } from "./reader-navigation";

it("普通续读不指定面板，笔记和错题入口只在对应教材生效", () => {
  expect(readingTarget(7)).toEqual({ to: "/reader/7", state: null });
  const notes = readingTarget(7, "notes");
  const mistakes = readingTarget(7, "mistakes");
  expect(parseReaderEntry(notes.state, 7)).toEqual({ panel: "notes" });
  expect(parseReaderEntry(mistakes.state, 7)).toEqual({ panel: "mistakes" });
  expect(parseReaderEntry(notes.state, 8)).toBeUndefined();
  expect(parseReaderEntry(mistakes.state, 8)).toBeUndefined();
});

it("练习入口保留原题号，其他教材不能复用同一跳题请求", () => {
  const target = readingTarget(7, { question: 12 });
  expect(target.to).toBe("/reader/7");
  expect(parseReaderEntry(target.state, 7)).toEqual({ panel: "practice", question: 12 });
  expect(parseReaderEntry(target.state, 8)).toBeUndefined();
});

it("忽略无关的历史状态，题号缺失或无效时只打开练习面板", () => {
  expect(parseReaderEntry(null, 7)).toBeUndefined();
  expect(parseReaderEntry("notes", 7)).toBeUndefined();
  expect(parseReaderEntry({ question: 12 }, 7)).toBeUndefined();
  expect(parseReaderEntry({ practiceFor: 7 }, 7)).toEqual({ panel: "practice" });
  expect(parseReaderEntry({ practiceFor: 7, question: "12" }, 7)).toEqual({ panel: "practice" });
  expect(parseReaderEntry({ practiceFor: 7, question: 0 }, 7)).toEqual({ panel: "practice" });
  expect(parseReaderEntry({ practiceFor: 7, question: 1.5 }, 7)).toEqual({ panel: "practice" });
});
