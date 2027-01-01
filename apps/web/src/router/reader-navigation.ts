import { readerPath } from "./paths";

export type ReadingDestination = "notes" | "mistakes" | { question: number };

type ReaderEntry = { panel: "notes" | "mistakes" } | { panel: "practice"; question?: number };
export type ReaderPanel = ReaderEntry["panel"];

function navigationState(materialId: number, destination?: ReadingDestination) {
  if (destination === "notes") {
    return { notesFor: materialId };
  }
  if (destination === "mistakes") {
    return { mistakesFor: materialId };
  }
  return destination ? { practiceFor: materialId, question: destination.question } : null;
}

// 资料卡、快捷操作和键盘打开共用同一条路径，普通续读不指定面板。
export function readingTarget(materialId: number, destination?: ReadingDestination) {
  return { to: readerPath(materialId), state: navigationState(materialId, destination) };
}

// 历史记录中的入口只对当时的教材有效。题号缺失时仍可打开练习面板。
export function parseReaderEntry(state: unknown, materialId: number): ReaderEntry | undefined {
  if (!state || typeof state !== "object") {
    return;
  }
  if ("notesFor" in state && state.notesFor === materialId) {
    return { panel: "notes" };
  }
  if ("mistakesFor" in state && state.mistakesFor === materialId) {
    return { panel: "mistakes" };
  }
  if ("practiceFor" in state && state.practiceFor === materialId) {
    const question = "question" in state ? state.question : undefined;
    if (typeof question === "number" && Number.isSafeInteger(question) && question > 0) {
      return { panel: "practice", question };
    }
    return { panel: "practice" };
  }
}
