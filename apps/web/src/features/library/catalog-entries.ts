import { practiceSummary } from "../practice/practice-session";
import type { LibraryMaterial } from "../reader/reader-store";
import { materialLabels } from "./material-label";

export type Sort = { key: "recent" | "title" | "progress"; direction: 1 | -1 };
export const recentSort: Sort = { key: "recent", direction: 1 };

export type CatalogQuery = {
  search: string;
  filter: "all" | "incomplete" | "complete";
  sort: Sort;
};

const names = new Intl.Collator("zh-CN", { numeric: true });

function normalize(text: string) {
  return text.normalize("NFKC").toLocaleLowerCase();
}

export function catalogEntries(materials: LibraryMaterial[]) {
  const labelFor = materialLabels(materials);
  return materials.map((material) => {
    const { book, bookFileName, quiz } = material;
    const label = labelFor(material);
    const total = quiz?.questions.length ?? 0;
    const progress = practiceSummary(material.practice, total);
    return {
      material,
      label,
      progress,
      ratio: total ? progress.mastered / total : 0,
      text: normalize([label, book.title, book.author, bookFileName, quiz?.fileName].join("\n")),
    };
  });
}

export type CatalogEntry = ReturnType<typeof catalogEntries>[number];

export function visibleEntries(entries: CatalogEntry[], { search, filter, sort }: CatalogQuery) {
  // 只剩一本教材时筛选栏会收起，不能再用隐藏的筛选条件挡住它。
  if (entries.length < 2) {
    return entries;
  }
  const words = normalize(search).trim().split(/\s+/).filter(Boolean);
  const visible = entries.filter(({ progress, text }) => {
    // 未添加题库的教材尚未完成练习，掌握比例按零处理。
    const matches = filter === "all" || progress.finished === (filter === "complete");
    return matches && words.every((word) => text.includes(word));
  });
  if (sort.key === "recent") {
    return visible;
  }
  return visible.sort((a, b) => {
    const byName = names.compare(a.material.materialName, b.material.materialName);
    return sort.key === "title"
      ? byName * sort.direction
      : (a.ratio - b.ratio) * sort.direction || byName;
  });
}

export function readingPosition({ book, selectedSectionIndex }: LibraryMaterial) {
  return `第 ${selectedSectionIndex + 1} / ${book.sections.length} ${book.format === "PDF" ? "页" : "节"}`;
}
