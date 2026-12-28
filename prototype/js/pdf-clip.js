import { drawClip } from "./pdf-page.js";

function feedback(message) {
  window.dispatchEvent(new CustomEvent("pl:toast", { detail: { message } }));
}

async function png(section, area, signal) {
  const canvas = document.createElement("canvas");
  await drawClip(canvas, section, area, signal);
  const image = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  signal.throwIfAborted();
  if (!image) {
    throw new Error("无法生成图片");
  }
  return image;
}

export async function copyClip(section, area, signal) {
  try {
    if (!navigator.clipboard?.write || !window.ClipboardItem) {
      feedback("当前浏览器无法复制图片，可保存到笔记");
      return;
    }
    const item = new ClipboardItem({ "image/png": png(section, area, signal) });
    await navigator.clipboard.write([item]);
    feedback("已复制图片");
  } catch {
    if (!signal.aborted) {
      feedback("复制失败，请允许剪贴板访问后重试");
    }
  }
}
