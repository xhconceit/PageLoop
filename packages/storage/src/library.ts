export type StoredFile = { fileName: string; digest: string };
export type StoredMaterial = {
  id: number;
  materialName: string;
  book: StoredFile;
  quiz: StoredFile | null;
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
  order: number[];
  upserts: StoredMaterial[];
  removedIds: number[];
  assets: Asset[];
};

// 启动和备份试读共用读取接口，候选库不提供保存或签收命令。
export type LibrarySource = {
  load: () => Promise<Library>;
  readAsset: (digest: string) => Promise<Uint8Array<ArrayBuffer>>;
};
