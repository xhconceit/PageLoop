import { Button } from "@pageloop/ui/components/button";
import { fullPage, targetKey } from "../../data/state/pdf-area";
import { useRecognition } from "../../shared/documents/ocr/use-recognition";
import { type Clip, renderClip } from "../../shared/documents/pdf/pdf-document";

async function readClip(clip: Clip, signal: AbortSignal) {
  const [{ recognizeText }, image] = await Promise.all([
    import("../../shared/documents/ocr/ocr"),
    renderClip(clip, "ocr", signal),
  ]);
  signal.throwIfAborted();
  const layout = targetKey(clip.area) === targetKey(fullPage) ? "page" : "block";
  return recognizeText(image, signal, layout);
}

type RecognizeProps = { clip: Clip; onText: (text: string) => void };

const messages = {
  idle: "本机识别简体中文和英文，结果将追加到笔记。",
  working: "正在识别，关闭或保存会取消识别。",
  success: "已追加识别结果，请核对后保存。",
  empty: "未识别到文字，可重新框选更清晰的区域。",
  failed: "本机识别失败，请重试或重新框选。",
  cancelled: "已取消识别。",
};

export function RecognizeClip({ clip, onText }: RecognizeProps) {
  const { status, working, recognize } = useRecognition((signal) => readClip(clip, signal), onText);
  return (
    <div className="flex shrink-0 items-center gap-2">
      <Button type="button" size="sm" variant="secondary" onClick={recognize}>
        {working ? "取消识别" : "识别文字"}
      </Button>
      <p className="text-muted-foreground text-xs" role="status">
        {messages[status]}
      </p>
    </div>
  );
}
