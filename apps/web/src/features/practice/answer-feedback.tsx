import type { ObjectiveQuestion } from "@pageloop/quiz";
import { Banner } from "@pageloop/ui/components/banner";
import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import type { Ref } from "react";
import { useReaderStore } from "../reader/reader-store";
import type { Advance } from "./practice-question";

export function referenceText(question: ObjectiveQuestion) {
  if (question.referenceAnswer) {
    return question.referenceAnswer;
  }
  if (question.type === "fill_blank") {
    return question.answer.map((accepted) => accepted.join(" 或 ")).join("；");
  }
  const keys = question.type === "single_choice" ? [question.answer] : question.answer;
  return keys.map((key) => `${key}　${question.options[key]}`).join("\n");
}

function incorrectText(marks: boolean[], explanation?: string) {
  const missed = marks.flatMap((correct, index) => (correct ? [] : [index + 1]));
  const message = missed.length ? `第 ${missed.join("、")} 空回答有误` : "回答有误";
  return explanation ? `${message}。${explanation}` : message;
}

function compareChoices(selected: string[], expected: string[]) {
  const missing = expected.filter((key) => !selected.includes(key));
  const extra = selected.filter((key) => !expected.includes(key));
  const details = [`已选 ${selected.join("、")}`];
  if (missing.length) {
    details.push(`漏选 ${missing.join("、")}`);
  }
  if (extra.length) {
    details.push(`多选 ${extra.join("、")}`);
  }
  return details.join("，");
}

type FeedbackProps = {
  question: ObjectiveQuestion;
  submitted: string[];
  correct: boolean;
  marks: boolean[];
  finished: boolean;
};

export function AnswerFeedback({ question, submitted, correct, marks, finished }: FeedbackProps) {
  const { explanation, referenceAnswer } = question;
  const showExplanation = correct && Boolean(explanation);
  const comparison =
    !correct && question.type === "multiple_choice"
      ? compareChoices(submitted, question.answer)
      : null;
  return (
    <>
      <Banner
        id="answer-message"
        variant={correct ? "success" : "error"}
        className="items-start gap-1.5 rounded-sm px-2.75 text-sm leading-normal whitespace-pre-wrap **:data-[slot=icon]:mt-0.5"
      >
        {correct ? "回答正确！" : incorrectText(marks, comparison ? undefined : explanation)}
        {showExplanation ? referenceAnswer : null}
        {comparison ? (
          <span data-choice-summary className="block font-semibold">
            {comparison}
          </span>
        ) : null}
        {finished ? <span className="mt-1 block font-semibold">本组练习已完成</span> : null}
      </Banner>
      <div className="bg-background border-control-border mt-2.5 flex items-start gap-2 rounded-md border px-3 py-2.5 text-sm leading-normal">
        {showExplanation ? (
          <Icon name="info" size="sm" className="text-muted-foreground mt-1" />
        ) : null}
        <div className="min-w-0">
          <h4 className="font-semibold">{showExplanation ? "解析" : "参考答案"}</h4>
          <p className="text-muted-foreground mt-0.75 wrap-anywhere whitespace-pre-wrap">
            {showExplanation ? explanation : referenceText(question)}
          </p>
          {comparison && explanation ? (
            <>
              <h4 className="mt-2 font-semibold">解析</h4>
              <p className="text-muted-foreground mt-0.75 wrap-anywhere whitespace-pre-wrap">
                {explanation}
              </p>
            </>
          ) : null}
        </div>
      </div>
    </>
  );
}

export function CancelRetry({ number }: { number: number }) {
  const cancel = useReaderStore((state) => state.cancelRetry);
  return (
    <Button type="button" variant="link" size="sm" onClick={() => cancel(number)}>
      取消重答
    </Button>
  );
}

type ActionProps = {
  advance: Advance | undefined;
  onRetry: () => void;
  ref?: Ref<HTMLButtonElement>;
};

export function AnswerActions({ advance, onRetry, ref }: ActionProps) {
  return (
    <>
      {advance ? (
        <Button ref={ref} type="button" shape="pill" onClick={advance.go}>
          {advance.resume ? "继续未完成题" : "下一题"}
        </Button>
      ) : null}
      <Button
        ref={advance ? null : ref}
        type="button"
        shape="pill"
        variant={advance ? "link" : "primary"}
        size={advance ? "sm" : "md"}
        className={
          advance ? "dark:text-muted-foreground dark:hover:text-foreground font-normal" : undefined
        }
        onClick={onRetry}
      >
        再练一次
      </Button>
    </>
  );
}
