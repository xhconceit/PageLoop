import { generatePath } from "react-router";

export const libraryPath = "/";
export const readerPattern = "/reader/:materialId";
export const examplesPath = "/components";

export function readerPath(id: number) {
  return generatePath(readerPattern, { materialId: String(id) });
}
