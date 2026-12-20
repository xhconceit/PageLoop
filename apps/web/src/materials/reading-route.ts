import { generatePath } from "react-router";

// 缺省编号仅用于兼容旧的 /reader 链接，新入口始终携带资料编号。
export const readerRoute = "/reader/:materialId?";

export function readerPath(id: number) {
  return generatePath(readerRoute, { materialId: String(id) });
}
