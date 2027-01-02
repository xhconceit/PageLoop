import { type PracticeSession, practiceSummary } from "@pageloop/quiz/practice";
import type { CatalogInfo, LibraryItem, StudyData } from "../../../data/state/material";
import type { CatalogQuery, CatalogSort } from "../../../shared/materials/catalog-view";
import { catalogInfo, materialLabels } from "../../../shared/materials/material-label";

export const recentSort: CatalogSort = { key: "recent", direction: 1 };

const names = new Intl.Collator("zh-CN", { numeric: true });

function normalize(text: string) {
  return text.normalize("NFKC").toLocaleLowerCase();
}

// 装入或释放正文会替换清单，只有作答或题量变化才需要重新统计。
const summaries = new WeakMap<
  PracticeSession["answers"],
  { total: number; progress: ReturnType<typeof practiceSummary> }
>();

function catalogProgress(practice: PracticeSession, total: number) {
  const cached = summaries.get(practice.answers);
  if (cached?.total === total) {
    return cached.progress;
  }
  const progress = practiceSummary(practice, total);
  summaries.set(practice.answers, { total, progress });
  return progress;
}

function catalogEntries(materials: LibraryItem[]) {
  const labelFor = materialLabels(materials);
  return materials.map((material) => {
    const { id, materialName, bookFileName, selectedSectionIndex, notes, practice, quiz } =
      material;
    const book = catalogInfo(material);
    const label = labelFor(material);
    const total = book.questionCount;
    const progress = catalogProgress(practice, total);
    return {
      material: {
        id,
        materialName,
        bookFileName,
        selectedSectionIndex,
        noteCount: notes.length,
        practice,
        quiz: quiz && { fileName: quiz.fileName },
      },
      book,
      label,
      progress,
      ratio: total ? progress.mastered / total : 0,
      text: normalize([label, book.title, book.author, bookFileName, quiz?.fileName].join("\n")),
    };
  });
}

export type CatalogEntry = ReturnType<typeof catalogEntries>[number];

export type CatalogMaterial = CatalogEntry["material"];

// 列表只订阅摘要，避免上一次渲染的行、事件和订阅继续持有教材及题库。
const catalogs = new WeakMap<LibraryItem[], CatalogEntry[]>();

export function selectCatalog({ materials }: StudyData) {
  let entries = catalogs.get(materials);
  if (!entries) {
    entries = catalogEntries(materials);
    catalogs.set(materials, entries);
  }
  return entries;
}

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

export function readingPosition({ selectedSectionIndex }: CatalogMaterial, book: CatalogInfo) {
  return `第 ${selectedSectionIndex + 1} / ${book.sectionCount} ${book.format === "PDF" ? "页" : "节"}`;
}
