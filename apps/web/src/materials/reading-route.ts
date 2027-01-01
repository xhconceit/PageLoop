import { generatePath } from "react-router";

export const readerRoute = "/reader/:materialId";

export function readerPath(id: number) {
  return generatePath(readerRoute, { materialId: String(id) });
}
