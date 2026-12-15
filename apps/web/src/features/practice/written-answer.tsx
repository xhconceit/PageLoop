import type { WrittenQuestion } from "@pageloop/quiz";
import { Badge } from "@pageloop/ui/components/badge";
import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { Textarea } from "@pageloop/ui/components/textarea";
import { cn } from "@pageloop/ui/lib/utils";
import { type Ref, useLayoutEffect, useRef } from "react";
import { useReaderStore } from "../reader/reader-store";
import { AnswerActions, CancelRetry } from "./answer-feedback";
import type { Advance, AnswerProps } from "./practice-question";
import { canSubmit, isReviewing, type PracticeAnswer } from "./practice-session";

// 按练习区可用高度调整输入框，矮且足够宽的抽屉将提交按钮放在右侧。
const essayLayout = {
  form: "grid-cols-1 gap-x-3 max-md-plus:[@media(width>=30rem)_and_(height<=25rem)]:grid",
  input: cn(
    "text-md min-h-44 leading-loose",
    "max-md-plus:[@media(height<47.5rem)]:min-h-18 max-md-plus:[@media(height<47.5rem)]:leading-normal",
    "[@container(16rem<=height<22rem)]:h-28 [@container(22rem<=height<30rem)]:h-40 [@container(height<16rem)]:h-18",
  ),
  draft: "max-md-plus:[@media(width>=30rem)_and_(height<=25rem)]:mt-0.5",
  actions: [
    "col-start-2 row-span-2 row-start-1 self-start",
    "max-md-plus:[@media(width>=30rem)_and_(height<=25rem)]:mt-0",
    "max-md-plus:[@media(width>=30rem)_and_(height<=25rem)]:flex-col",
    "max-md-plus:[@media(width>=30rem)_and_(height<=25rem)]:gap-1",
  ],
};

export function WrittenAnswer({
  question,
  answer,
  advance,
  finished,
  read,
}: AnswerProps<WrittenQuestion>) {
  const { number, referenceAnswer } = question;
  const comparing = isReviewing(answer) && typeof answer.submitted === "string";
  const wasComparing = useRef(comparing);
  const input = useRef<HTMLTextAreaElement>(null);
  const comparison = useRef<HTMLDListElement>(null);

  // 提交和重答会替换控件，先把焦点和滚动位置移到新内容，避免绘制后跳动。
  useLayoutEffect(() => {
    if (wasComparing.current !== comparing) {
      wasComparing.current = comparing;
      const target = comparing ? comparison.current : input.current;
      target?.focus({ preventScroll: true });
      // 对照时从作答开头读起，短答案下方留出自评按钮的位置。
      target?.scrollIntoView({ block: comparing ? "start" : "nearest" });
    }
  }, [comparing]);

  if (!comparing) {
    return <WrittenDraft ref={input} question={question} answer={answer} read={read} />;
  }
  return (
    <>
      <dl
        ref={comparison}
        tabIndex={-1}
        aria-label="自评对照"
        className="bg-background border-control-border focus-visible:outline-brand-accent text-md rounded-md border px-3.5 py-3 leading-relaxed wrap-anywhere focus-visible:outline-2 focus-visible:-outline-offset-2"
      >
        <dt className="text-muted-foreground mb-1 text-xs leading-normal font-semibold">
          我的作答
        </dt>
        <dd className="whitespace-pre-wrap">{answer.submitted}</dd>
        <dt className="text-muted-foreground border-control-border mt-1.5 mb-1 border-t pt-1.5 text-xs leading-normal font-semibold">
          参考答案
        </dt>
        <dd className="whitespace-pre-wrap">{referenceAnswer}</dd>
      </dl>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Assessment number={number} result={answer.result} advance={advance} finished={finished} />
        {read}
      </div>
    </>
  );
}

type DraftProps = Pick<AnswerProps<WrittenQuestion>, "question" | "answer" | "read"> & {
  ref: Ref<HTMLTextAreaElement>;
};

function WrittenDraft({ ref, question, answer, read }: DraftProps) {
  const { number } = question;
  const essay = question.type === "essay";
  const layout = essay ? essayLayout : undefined;
  const updateDraft = useReaderStore((state) => state.updateDraft);
  const submit = useReaderStore((state) => state.submitAnswer);
  const draft = typeof answer?.draft === "string" ? answer.draft : "";
  const submitEnabled = canSubmit(question, draft);

  return (
    <form
      className={layout?.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (submitEnabled) {
          submit(number);
        }
      }}
    >
      <Textarea
        aria-label="我的作答"
        ref={ref}
        {...(essay ? { rows: 7 } : { minRows: 5, maxRows: 10 })}
        className={layout?.input ?? "text-md leading-relaxed"}
        value={draft}
        placeholder={
          essay
            ? "输入你的论述要点（支持分条作答，提交后可对照参考答案自评）…"
            : "用自己的话写下回答…"
        }
        onChange={(event) => updateDraft(number, event.currentTarget.value)}
      />
      <div
        className={cn(
          "text-muted-foreground text-xxs mt-1.5 flex items-center justify-between gap-1 font-normal",
          layout?.draft,
        )}
      >
        <span>{submitEnabled ? "草稿已保留在本次会话" : ""}</span>
        <span className="tabular-nums">{Array.from(draft.trim()).length} 字</span>
      </div>
      <div className={cn("mt-4 flex flex-wrap items-center gap-2", layout?.actions)}>
        <Button type="submit" shape="pill" disabled={!submitEnabled}>
          提交并对照参考答案
        </Button>
        {answer?.retrying ? <CancelRetry number={number} /> : null}
        {read}
      </div>
    </form>
  );
}

type AssessmentProps = {
  number: number;
  result: PracticeAnswer["result"];
  advance: Advance | undefined;
  finished: boolean;
};

function Assessment({ number, result, advance, finished }: AssessmentProps) {
  const assess = useReaderStore((state) => state.assessAnswer);
  const retry = useReaderStore((state) => state.retryAnswer);
  const focusAfterAssessment = useRef(false);
  const autoAdvance = advance && !advance.resume;

  function evaluate(correct: boolean) {
    focusAfterAssessment.current = !(correct && autoAdvance);
    assess(number, correct ? "correct" : "incorrect");
    if (correct && autoAdvance) {
      advance.go();
    }
  }

  function attachPrimary(button: HTMLButtonElement | null) {
    if (button && focusAfterAssessment.current) {
      focusAfterAssessment.current = false;
      button.focus();
    }
  }

  function onRetry() {
    retry(number);
  }

  if (result) {
    const correct = result === "correct";
    return (
      <>
        <Badge role="status" variant={correct ? "success" : "error"}>
          <Icon name={correct ? "check" : "x"} size="sm" />
          {correct ? "答对" : "答错"}
        </Badge>
        {finished ? (
          <span role="status" className="text-success text-sm font-semibold">
            本组练习已完成
          </span>
        ) : null}
        <AnswerActions
          ref={attachPrimary}
          advance={correct ? advance : undefined}
          onRetry={onRetry}
        />
        <Button
          type="button"
          variant="link"
          size="sm"
          className="text-muted-foreground font-normal"
          onClick={() => assess(number, correct ? "incorrect" : "correct")}
        >
          {correct ? "改评为答错" : "改评为答对"}
        </Button>
      </>
    );
  }

  return (
    <>
      <Button
        type="button"
        shape="pill"
        className="bg-success text-background not-disabled:not-aria-disabled:hover:bg-success/90"
        onClick={() => evaluate(true)}
      >
        <Icon name="check" size="sm" />
        {autoAdvance ? "我答对了，下一题" : "我答对了"}
      </Button>
      <Button
        type="button"
        variant="link"
        size="sm"
        className="font-normal"
        onClick={() => evaluate(false)}
      >
        我答错了
      </Button>
      <Button type="button" variant="link" size="sm" className="font-normal" onClick={onRetry}>
        再练一次
      </Button>
    </>
  );
}
