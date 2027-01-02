import { Button } from "@pageloop/ui/components/button";
import { cn } from "@pageloop/ui/lib/utils";
import { useEffect, useState } from "react";
import { fullPage } from "../../../data/state/pdf-area";
import { renderClip } from "../../../shared/documents/pdf/pdf-document";
import { pdfParagraphEnds } from "../pdf/pdf-paragraphs";

// 只缓存仍在内存中的原件对应的识别文字。画布、worker 和未成功的任务不会随教材保留。
const pages = new WeakMap<Blob, Map<number, string>>();

async function readPage(file: Blob, pageNumber: number, signal: AbortSignal) {
  const cached = pages.get(file)?.get(pageNumber);
  if (cached) {
    return cached;
  }
  const { recognizeText } = await import("../../../shared/documents/ocr/ocr");
  signal.throwIfAborted();
  const image = await renderClip({ file, pageNumber, area: fullPage }, "ocr", signal);
  signal.throwIfAborted();
  const text = await recognizeText(image, signal, "page");
  signal.throwIfAborted();
  if (text) {
    const book = pages.get(file) ?? new Map<number, string>();
    book.set(pageNumber, text);
    pages.set(file, book);
  }
  return text;
}

const messages = {
  working: "正在本机识别本页文字…",
  cancelled: "已取消识别，可在工具栏切回原版。",
  empty: "本页未识别到文字，可在工具栏切回原版查看图片。",
  failed: "本页文字识别失败，可重试或在工具栏切回原版。",
};

type Result = keyof typeof messages | { text: string };
type Props = { file: Blob; pageNumber: number; size: string };

// 阅读区按教材和页码重置本组件。更换字号不影响当前页的识别任务。
export function ScannedText({ file, pageNumber, size }: Props) {
  const [result, setResult] = useState<Result>("working");
  useEffect(() => {
    if (result !== "working") {
      return;
    }
    const task = new AbortController();
    const { signal } = task;
    readPage(file, pageNumber, signal).then(
      (text) => {
        if (!signal.aborted) {
          setResult(text ? { text } : "empty");
        }
      },
      () => {
        if (!signal.aborted) {
          setResult("failed");
        }
      },
    );
    return () => task.abort();
  }, [file, pageNumber, result]);

  if (typeof result === "string") {
    const working = result === "working";
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p role="status" className="text-muted-foreground text-sm">
          {messages[result]}
        </p>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => setResult(working ? "cancelled" : "working")}
        >
          {working ? "取消识别" : "重新识别"}
        </Button>
      </div>
    );
  }

  return (
    <>
      <p role="status" className="text-muted-foreground mb-3 text-xs leading-relaxed">
        本机识别结果仅供参考。可选中复制文字，也可记整页笔记。
      </p>
      {pdfParagraphEnds(result.text).map((end, index, ends) => {
        const start = (ends[index - 1] ?? -1) + 1;
        const text = result.text
          .slice(start, end)
          .replace(/(?<=\p{Script=Han})\n(?=\p{Script=Han})/gu, "")
          .replaceAll("\n", " ");
        if (!text.trim()) {
          return null;
        }
        return (
          <p
            key={start}
            data-size={size}
            className={cn(
              "text-md selection:bg-brand-accent/18 mt-2.5 font-serif leading-loose font-normal tracking-wide wrap-anywhere select-text selection:text-inherit",
              "data-[size=大]:text-lg data-[size=小]:text-sm data-[size=特大]:text-xl",
            )}
          >
            {text}
          </p>
        );
      })}
    </>
  );
}
