export type StoredFile = { fileName: string; digest: string };
export type StoredMaterial = {
  id: number;
  materialName: string;
  book: StoredFile;
  quiz: StoredFile | null;
  info: unknown;
  progress: unknown;
};

export type Library = {
  version: 1;
  generation: string;
  revision: number;
  nextMaterialId: number;
  materials: StoredMaterial[];
};

export type Asset = { digest: string; base64: string };
export type SaveRequest = {
  version: 1;
  generation: string;
  requestId: string;
  expectedRevision: number;
  nextMaterialId: number;
  // 省略时保留已提交的资料顺序。增删资料时必须传入完整清单。
  order?: number[];
  upserts: StoredMaterial[];
  removedIds: number[];
  assets: Asset[];
};

export type LibrarySource = {
  load: () => Promise<Library>;
  readAsset: (digest: string) => Promise<Uint8Array<ArrayBuffer>>;
};
