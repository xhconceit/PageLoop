import { Button } from "@pageloop/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@pageloop/ui/components/dialog";
import { Textarea } from "@pageloop/ui/components/textarea";
import { useMemo, useRef, useState } from "react";
import type { AiPrompt } from "../shared/study/ai-prompts";

export function AiPromptDialog({ prompt }: { prompt: AiPrompt }) {
  const { title, description } = prompt;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" size="xs" variant="link" className="h-6 px-0 font-normal">
          {title}
        </Button>
      </DialogTrigger>
      <DialogContent className="gap-3.5">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <PromptPreview prompt={prompt} />
      </DialogContent>
    </Dialog>
  );
}

// 弹窗打开后再生成正文，复制状态变化时复用当前内容。
function PromptPreview({ prompt }: { prompt: AiPrompt }) {
  const content = useMemo(() => prompt.getContent(), [prompt]);
  const field = useRef<HTMLTextAreaElement>(null);
  const [status, setStatus] = useState<"idle" | "copying" | "copied" | "manual">("idle");

  async function copy() {
    setStatus("copying");
    try {
      await navigator.clipboard.writeText(content);
      setStatus("copied");
    } catch {
      setStatus("manual");
      field.current?.focus();
      field.current?.select();
    }
  }

  return (
    <>
      <Textarea
        ref={field}
        aria-label="提示词内容"
        value={content}
        readOnly
        className="h-72 min-h-24 resize-none text-sm leading-relaxed font-normal"
      />
      <DialogFooter className="shrink-0">
        <span role="status" className="text-muted-foreground mr-auto text-xs font-normal">
          {status === "manual" ? "无法自动复制，请手动复制上方文字。" : null}
          {status === "copied" ? "已复制" : null}
        </span>
        <DialogClose asChild>
          <Button type="button" variant="secondary">
            关闭
          </Button>
        </DialogClose>
        <Button type="button" onClick={copy} aria-disabled={status === "copying"}>
          {status === "copying" ? "正在复制…" : "复制提示词"}
        </Button>
      </DialogFooter>
    </>
  );
}
