// 经典 worker 需要 importScripts，保持编译后的脚本没有模块导出。
type OcrInput = import("./ocr-input").OcrInput;

// Tesseract.js-core 仅提供 Emscripten 的脚本，限定本 worker 使用的接口。
declare function importScripts(url: string): void;
declare function TesseractCore(options: { wasmBinary: ArrayBuffer }): Promise<{
  FS: { writeFile(path: string, bytes: Uint8Array): void };
  TessBaseAPI: new () => {
    Init(path: null, languages: string, engine: number): number;
    SetPageSegMode(mode: number): void;
    SetImageFile(): number;
    SetSourceResolution(ppi: number): void;
    Recognize(monitor: null): number;
    GetUTF8Text(): string;
    MeanTextConf(): number;
    End(): void;
  };
}>;

async function resource(url: string) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("无法加载本地文字识别资源。");
  }
  // Web 服务器可能已经解压 .gz，桌面端直接返回压缩文件。
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const unzipped = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Response(unzipped).arrayBuffer();
  }
  return bytes.buffer;
}

async function smallerImage(image: Blob) {
  const bitmap = await createImageBitmap(image);
  try {
    const canvas = new OffscreenCanvas(Math.ceil(bitmap.width / 3), Math.ceil(bitmap.height / 3));
    const context = canvas.getContext("2d");
    if (!context) {
      return;
    }
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return (await canvas.convertToBlob()).arrayBuffer();
  } finally {
    bitmap.close();
  }
}

async function recognize({ image, layout, script, wasm, chinese, english }: OcrInput) {
  importScripts(script);
  const [core, zh, en, png] = await Promise.all([
    resource(wasm).then((wasmBinary) => TesseractCore({ wasmBinary })),
    resource(chinese),
    resource(english),
    image.arrayBuffer(),
  ]);
  core.FS.writeFile("chi_sim.traineddata", new Uint8Array(zh));
  core.FS.writeFile("eng.traineddata", new Uint8Array(en));
  const api = new core.TessBaseAPI();
  function read(bytes: ArrayBuffer, resolution: number) {
    core.FS.writeFile("/input", new Uint8Array(bytes));
    if (api.SetImageFile()) {
      throw new Error("无法读取图像。");
    }
    api.SetSourceResolution(resolution);
    if (api.Recognize(null)) {
      throw new Error("无法识别图像。");
    }
    return { text: api.GetUTF8Text(), confidence: api.MeanTextConf() };
  }
  try {
    const lstmOnly = 1;
    if (api.Init(null, "eng+chi_sim", lstmOnly)) {
      throw new Error("无法加载文字识别模型。");
    }
    // 整页自动判断分栏和段落（PSM_AUTO），框选按单个文本块识别（PSM_SINGLE_BLOCK）。
    api.SetPageSegMode(layout === "page" ? 3 : 6);
    const first = read(png, 72 * 3);
    // 3 倍渲染有助于识别正文，但扫描封面上的标题可能过大。
    // 只为低置信度的短文本重试，缩小后若丢失大段内容，仍保留初次结果。
    if (first.confidence >= 80 || first.text.length > 120) {
      return first.text;
    }
    try {
      const small = await smallerImage(image);
      if (small) {
        const retry = read(small, 72);
        if (retry.confidence > first.confidence && retry.text.length * 2 >= first.text.length) {
          return retry.text;
        }
      }
    } catch {
      // 旧版 WebView 可能没有离屏画布，仍可使用第一次识别的文字。
      return first.text;
    }
    return first.text;
  } finally {
    api.End();
  }
}

self.onmessage = ({ data }: MessageEvent<OcrInput>) => {
  recognize(data).then(
    (text) => self.postMessage(text),
    () => self.postMessage(null),
  );
};
