import type { TextRange } from "./text-marks";

// 以显示方向的左上角为原点。用整数万分比存储，缩放、换屏后坐标仍可直接比较。
export type PdfArea = { left: number; top: number; right: number; bottom: number };
export type NoteTarget = TextRange | PdfArea | null;
export const pageUnits = 10000;
export const fullPage: PdfArea = { left: 0, top: 0, right: pageUnits, bottom: pageUnits };

function isUnit(n: unknown): n is number {
  return typeof n === "number" && Number.isSafeInteger(n);
}

export function isPdfArea(value: unknown): value is PdfArea {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const keys = Object.keys(value);
  if (keys.length !== 4 || !keys.every((key) => Object.hasOwn(fullPage, key))) {
    return false;
  }
  if (!("left" in value && "top" in value && "right" in value && "bottom" in value)) {
    return false;
  }
  const { left, top, right, bottom } = value;
  return (
    isUnit(left) &&
    isUnit(top) &&
    isUnit(right) &&
    isUnit(bottom) &&
    left >= 0 &&
    left < right &&
    right <= pageUnits &&
    top >= 0 &&
    top < bottom &&
    bottom <= pageUnits
  );
}

export function targetKey(target: NoteTarget) {
  if (!target) {
    return "page";
  }
  if ("start" in target) {
    return `text-${target.start}-${target.end}`;
  }
  return `area-${target.left}-${target.top}-${target.right}-${target.bottom}`;
}

export function areaStyle(area: PdfArea) {
  return {
    left: `${area.left / 100}%`,
    top: `${area.top / 100}%`,
    width: `${(area.right - area.left) / 100}%`,
    height: `${(area.bottom - area.top) / 100}%`,
  };
}
