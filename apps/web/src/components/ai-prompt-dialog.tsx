import type { QuizQuestion } from "@pageloop/quiz";
import type { PracticeAnswer } from "@pageloop/quiz/practice";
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
import { useRef, useState } from "react";
import quizPrompt from "../../../../examples/PageLoop-AI出题提示词.txt?raw";
import { answerPrompt } from "../shared/study/answer-prompt";

type PromptProps =
  | { kind: "quiz" }
  | {
      kind: "answer";
      question: QuizQuestion;
      answer: PracticeAnswer | undefined;
      view?: "practice" | "mistake";
    };

export function AiPromptDialog(props: PromptProps) {
  const title = props.kind === "quiz" ? "AI 出题提示词" : "AI 答题提示词";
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
          <DialogDescription>
            {props.kind === "quiz"
              ? "把提示词和教材一起发给 AI，将返回的 JSON 保存为 .json 文件，再作为配套题库导入。提示词不含你的教材。"
              : "提交前请 AI 给提示，提交后请它讲解。复制前请核对题目和作答，PageLoop 不会自动发送内容。"}
          </DialogDescription>
        </DialogHeader>
        <PromptPreview {...props} />
      </DialogContent>
    </Dialog>
  );
}

// 弹窗打开后才组装当前题目，关闭时一并释放本次复制反馈。
function PromptPreview(props: PromptProps) {
  const content =
    props.kind === "quiz"
      ? quizPrompt.trim()
      : answerPrompt(props.question, props.answer, props.view);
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
