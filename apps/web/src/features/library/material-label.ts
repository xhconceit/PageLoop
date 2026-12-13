import type { LibraryMaterial } from "../reader/reader-store";

type NamedMaterial = Pick<LibraryMaterial, "id" | "materialName">;

// 对整份资料库判重，搜索、排序或只列出有题库的资料时，编号保持一致。
export function materialLabels(materials: NamedMaterial[]) {
  const names = new Set<string>();
  const duplicates = new Set<string>();
  for (const { materialName } of materials) {
    if (names.has(materialName)) {
      duplicates.add(materialName);
    }
    names.add(materialName);
  }

  return ({ id, materialName }: NamedMaterial) =>
    duplicates.has(materialName) ? `#${id} · ${materialName}` : materialName;
}
