import chinese from "@tesseract.js-data/chi_sim/4.0.0_best_int/chi_sim.traineddata.gz?url";
import english from "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url";
import script from "tesseract.js-core/tesseract-core-simd.js?url";
import wasm from "tesseract.js-core/tesseract-core-simd.wasm?url";

export type OcrInput = {
  image: Blob;
  layout: "block" | "page";
  script: string;
  wasm: string;
  chinese: string;
  english: string;
};

function normalizeText(text: string) {
  // Tesseract 会按词切开中文。保留段落、英文单词及中英文之间的空格。
  return text
    .trim()
    .replace(/(\p{Script=Han})[ \t]+(?=\p{Script=Han})/gu, "$1")
    .replace(/[ \t]*([，。！？、；：])[ \t]*/gu, "$1");
}

// 每次识别独占一个 worker，取消时连同模型加载和同步运行的 WASM 一起终止。
export async function recognizeText(
  image: HTMLCanvasElement,
  signal: AbortSignal,
  layout: OcrInput["layout"] = "block",
): Promise<string> {
  signal.throwIfAborted();
  const worker = new Worker(new URL("./ocr-worker.ts", import.meta.url));
  const cleanup = new AbortController();
  try {
    return await new Promise<string>((resolve, reject) => {
      const fail = () => reject(new Error("本地文字识别失败，请重新选择区域后重试。"));
      signal.addEventListener("abort", () => reject(signal.reason), { signal: cleanup.signal });
      worker.onerror = fail;
      worker.onmessageerror = fail;
      worker.onmessage = ({ data }: MessageEvent<unknown>) => {
        if (typeof data !== "string") {
          fail();
          return;
        }
        resolve(normalizeText(data));
      };
      image.toBlob((blob) => {
        if (!blob) {
          fail();
        } else if (!cleanup.signal.aborted) {
          worker.postMessage({
            image: blob,
            layout,
            script,
            wasm,
            chinese,
            english,
          } satisfies OcrInput);
        }
      });
    });
  } finally {
    cleanup.abort();
    worker.terminate();
  }
}
