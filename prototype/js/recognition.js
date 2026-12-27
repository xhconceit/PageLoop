// 每次识别独立运行。关闭阅读区或取消时立即释放位图和字模，不让上一张图的结果写入下一张。
async function recognizeLines(canvas, signal, area) {
  signal?.throwIfAborted();
  const left = area ? (area.left * canvas.width) / 10000 : 0;
  const top = area ? (area.top * canvas.height) / 10000 : 0;
  const width = area ? ((area.right - area.left) * canvas.width) / 10000 : canvas.width;
  const height = area ? ((area.bottom - area.top) * canvas.height) / 10000 : canvas.height;
  if (!width || !height) {
    return [];
  }
  let worker;
  let cancel;
  try {
    const scale = Math.min(1, 2400 / Math.max(width, height));
    const frame = new OffscreenCanvas(Math.ceil(width * scale), Math.ceil(height * scale));
    const context = frame.getContext("2d");
    context.fillStyle = "white";
    context.fillRect(0, 0, frame.width, frame.height);
    context.drawImage(canvas, left, top, width, height, 0, 0, frame.width, frame.height);
    worker = new Worker(new URL("./recognition-worker.js", import.meta.url), { type: "module" });
    const result = await new Promise((resolve, reject) => {
      cancel = () => reject(signal.reason);
      signal?.addEventListener("abort", cancel, { once: true });
      worker.onerror = (event) => {
        event.preventDefault();
        resolve([]);
      };
      worker.onmessage = (event) => resolve(event.data);
      const bitmap = frame.transferToImageBitmap();
      worker.postMessage(bitmap, [bitmap]);
    });
    signal?.throwIfAborted();
    return result;
  } catch {
    signal?.throwIfAborted();
    return [];
  } finally {
    worker?.terminate();
    if (cancel) {
      signal?.removeEventListener("abort", cancel);
    }
  }
}

export async function recognizeImage(canvas, signal) {
  const lines = await recognizeLines(canvas, signal);
  return lines.map((line) => line.text).join("\n");
}

// 混合页只识别选区内的底图，避免把已绘制的文字层再次识别。重叠的隐藏文本层优先保留原文。
export async function recognizeMixedClip(blob, area, source, signal) {
  signal.throwIfAborted();
  const bitmap = await createImageBitmap(blob);
  try {
    const scanned = await recognizeLines(bitmap, signal, area);
    const extra = scanned.filter(
      (line) =>
        !source.some(
          (row) =>
            row.top < line.bottom &&
            row.bottom > line.top &&
            row.left < line.right &&
            row.right > line.left &&
            (row.hidden || row.text.replace(/\s/g, "") === line.text.replace(/\s/g, "")),
        ),
    );
    return [...source, ...extra]
      .sort((a, b) => a.top - b.top || a.left - b.left)
      .map((line) => line.text)
      .join("\n");
  } finally {
    bitmap.close();
  }
}
