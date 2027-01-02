import type { LibraryMaterial } from "../material";
import type { StudyState } from "../study-types";

// 阅读、作答和标注只替换目标资料，顺序仅由显式打开或导入改变。
type ReadingChanges = Partial<
  Pick<LibraryMaterial, "selectedSectionIndex" | "readingPosition" | "practice" | "marks" | "notes">
>;

export function updateCurrent(state: StudyState, changes: ReadingChanges) {
  return state.materials.map((item) =>
    item.id === state.currentMaterialId ? { ...item, ...changes } : item,
  );
}
