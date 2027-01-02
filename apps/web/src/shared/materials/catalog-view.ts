export type CatalogSort = { key: "recent" | "title" | "progress"; direction: 1 | -1 };

export type CatalogQuery = {
  search: string;
  filter: "all" | "incomplete" | "complete";
  sort: CatalogSort;
};

// 离开资料库时由 AppShell 暂存，返回时恢复。目录视图不写入学习记录。
export type CatalogSnapshot = {
  nextMaterialId: number;
  query: CatalogQuery;
  top: number;
};
