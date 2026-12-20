export type OcrInput = {
  image: Blob;
  layout: "block" | "page";
  script: string;
  wasm: string;
  chinese: string;
  english: string;
};
