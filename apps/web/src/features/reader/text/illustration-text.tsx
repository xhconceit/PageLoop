import { Button } from "@pageloop/ui/components/button";
import { Textarea } from "@pageloop/ui/components/textarea";
import { type RefObject, useRef, useState } from "react";
import { useRecognition } from "../../../shared/documents/ocr/use-recognition";

async function readPicture(image: HTMLImageElement | null, signal: AbortSignal) {
  if (!image) {
    throw new Error("图片尚未加载。");
  }
  const [{ recognizeText }] = await Promise.all([
    import("../../../shared/documents/ocr/ocr"),
    image.decode(),
  ]);
  signal.throwIfAborted();
  // 按原图而非弹窗缩放比例识别。透明底叠在白色画布上，限制长边以控制峰值内存。
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  const scale = Math.min(2, 4096 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("无法读取图片。");
  }
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return recognizeText(canvas, signal, "page");
}

const messages = {
  idle: "在本机识别简体中文和英文",
  working: "正在本机识别文字…",
  cancelled: "已取消识别。",
  empty: "未识别到文字，请检查原图是否清晰。",
  failed: "图片识别失败，请重试。",
  success: "识别结果仅供参考，请核对原图。",
};

export function IllustrationText({ image }: { image: RefObject<HTMLImageElement | null> }) {
  const [text, setText] = useState("");
  const result = useRef<HTMLTextAreaElement>(null);
  const { status, working, recognize } = useRecognition(
    (signal) => readPicture(image.current, signal),
    setText,
  );
  return (
    <div className="flex shrink-0 flex-col gap-2">
      <div className="flex items-center justify-center gap-3">
        <Button type="button" variant="secondary" size="sm" onClick={recognize}>
          {working ? "取消识别" : "识别文字"}
        </Button>
        <p role="status" className="text-muted-foreground text-xs">
          {messages[status]}
        </p>
        {text ? (
          <Button type="button" variant="link" size="sm" onClick={() => result.current?.select()}>
            全选
          </Button>
        ) : null}
      </div>
      {text ? (
        <Textarea
          ref={result}
          aria-label="插图识别结果"
          className="w-full"
          value={text}
          readOnly
          minRows={2}
          maxRows={4}
        />
      ) : null}
    </div>
  );
}
