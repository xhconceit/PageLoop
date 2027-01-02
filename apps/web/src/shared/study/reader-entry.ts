import { paths } from "../../config/paths";

export type ReaderEntry =
  | { panel: "notes" | "mistakes"; question?: never }
  | { panel: "practice"; question?: number };

export type ReaderPanel = ReaderEntry["panel"];

// 普通续读只打开教材。指定面板时，把入口和教材编号一起交给阅读页。
export function readingTarget(materialId: number, entry?: ReaderEntry) {
  const to = paths.reader.getHref(materialId);
  const state = entry ? { ...entry, materialId } : null;
  return { to, state };
}

export function parseReaderEntry(state: unknown, materialId: number): ReaderEntry | undefined {
  if (!state || typeof state !== "object") {
    return;
  }
  if (!("materialId" in state)) {
    return parseLegacyEntry(state, materialId);
  }
  if (state.materialId !== materialId || !("panel" in state)) {
    return;
  }

  const { panel } = state;
  if (panel === "notes" || panel === "mistakes") {
    return { panel };
  }
  if (panel === "practice") {
    return practiceEntry(state);
  }
}

// 题号缺失或无效时仍打开练习面板，保留当前进度。
function practiceEntry(state: object): ReaderEntry {
  const question = "question" in state ? state.question : undefined;
  if (typeof question === "number" && Number.isSafeInteger(question) && question > 0) {
    return { panel: "practice", question };
  }
  return { panel: "practice" };
}

// 更新前的浏览器历史记录用不同的字段保存教材编号。
function parseLegacyEntry(state: object, materialId: number): ReaderEntry | undefined {
  if ("notesFor" in state && state.notesFor === materialId) {
    return { panel: "notes" };
  }
  if ("mistakesFor" in state && state.mistakesFor === materialId) {
    return { panel: "mistakes" };
  }
  if ("practiceFor" in state && state.practiceFor === materialId) {
    return practiceEntry(state);
  }
}
