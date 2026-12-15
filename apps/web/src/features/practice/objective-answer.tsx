import type { ChoiceQuestion, FillBlankQuestion, ObjectiveQuestion } from "@pageloop/quiz";
import { Button } from "@pageloop/ui/components/button";
import { Checkbox } from "@pageloop/ui/components/checkbox";
import { Input } from "@pageloop/ui/components/input";
import { Radio } from "@pageloop/ui/components/radio";
import { cn } from "@pageloop/ui/lib/utils";
import { useLayoutEffect, useRef } from "react";
import { useReaderStore } from "../reader/reader-store";
import { AnswerActions, AnswerFeedback, CancelRetry } from "./answer-feedback";
import type { Advance, AnswerProps } from "./practice-question";
import { canSubmit, checkBlanks, isReviewing, lockCorrectBlanks } from "./practice-session";

export function ObjectiveAnswer({
  question,
  answer,
  advance,
  finished,
  read,
}: AnswerProps<ObjectiveQuestion>) {
  const { number } = question;
  const updateDraft = useReaderStore((state) => state.updateDraft);
  const submit = useReaderStore((state) => state.submitAnswer);
  const form = useRef<HTMLFormElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const submitted = Array.isArray(answer?.submitted) ? answer.submitted : null;
  const reviewing = submitted !== null && isReviewing(answer);
  const wasReviewing = useRef(reviewing);
  const correct = answer?.result === "correct";
  const draft = Array.isArray(answer?.draft) ? answer.draft : [];
  const values = reviewing ? submitted : draft;
  const marks = question.type === "fill_blank" && submitted ? checkBlanks(question, submitted) : [];
  const submitEnabled = !reviewing && canSubmit(question, draft);

  function edit(next: string[]) {
    updateDraft(number, next);
  }

  // 仅在当前题的作答、反馈状态切换时移动焦点，在下一次键盘操作前完成。
  useLayoutEffect(() => {
    if (wasReviewing.current === reviewing) {
      return;
    }
    wasReviewing.current = reviewing;
    if (reviewing) {
      feedback.current?.focus({ preventScroll: true });
      // 窄屏尽量同时露出反馈和下方的重答或下一题按钮，长解析从头阅读。
      feedback.current?.scrollIntoView({ block: "start" });
    } else {
      const checked = form.current?.querySelector<HTMLInputElement>("input:checked");
      (checked ?? form.current?.querySelector<HTMLInputElement>("input:enabled"))?.focus();
    }
  }, [reviewing]);

  return (
    <form
      ref={form}
      onSubmit={(event) => {
        event.preventDefault();
        if (submitEnabled) {
          submit(number);
        }
      }}
    >
      <fieldset disabled={reviewing} aria-labelledby="practice-prompt" className="min-w-0">
        {question.type === "fill_blank" ? (
          <Blanks
            question={question}
            values={values}
            onChange={edit}
            marks={marks}
            reviewing={reviewing}
            lockCorrect={lockCorrectBlanks(answer)}
          />
        ) : (
          <Choices question={question} values={values} onChange={edit} />
        )}
      </fieldset>
      {/* 多选判错时给反馈留出滚动空间，较矮的抽屉由内容自然撑开。 */}
      <div className="max-md-plus:has-data-choice-summary:[@container(height>=24rem)]:min-h-104">
        {reviewing ? (
          <div ref={feedback} tabIndex={-1} className="mt-3 outline-none">
            <AnswerFeedback
              question={question}
              submitted={submitted}
              correct={correct}
              marks={marks}
              finished={finished}
            />
          </div>
        ) : null}
        <div className="mt-4.75 flex flex-wrap items-center gap-2.5">
          {reviewing ? (
            <GradedActions number={number} correct={correct} advance={advance} />
          ) : (
            <>
              <Button type="submit" shape="pill" disabled={!submitEnabled}>
                提交答案
              </Button>
              {answer?.retrying ? <CancelRetry number={number} /> : null}
            </>
          )}
          {read}
        </div>
      </div>
    </form>
  );
}

type GradedProps = { number: number; correct: boolean; advance: Advance | undefined };

function GradedActions({ number, correct, advance }: GradedProps) {
  const retry = useReaderStore((state) => state.retryAnswer);
  if (correct) {
    return <AnswerActions advance={advance} onRetry={() => retry(number)} />;
  }
  return (
    <Button type="button" shape="pill" onClick={() => retry(number)}>
      重新作答
    </Button>
  );
}

type FieldProps<T> = {
  question: T;
  values: string[];
  onChange: (values: string[]) => void;
};

function Choices({ question, values, onChange }: FieldProps<ChoiceQuestion>) {
  const single = question.type === "single_choice";
  const Control = single ? Radio : Checkbox;
  return (
    <div className={single ? undefined : "grid gap-1.5"}>
      {Object.entries(question.options).map(([key, label], index) => {
        const checked = values.includes(key);
        const id = `choice-${question.number}-${index}`;
        return (
          <label
            key={key}
            htmlFor={id}
            className={cn(
              "group has-enabled:not-has-checked:hover:bg-control-border/50 has-checked:bg-control sm:text-md has-checked:inset-ring-brand-accent has-checked:shadow-brand-accent/7 relative flex min-h-10.5 items-baseline gap-3 rounded-sm py-2.25 pr-2 pl-3 text-sm leading-normal transition-colors duration-170 has-checked:shadow-sm has-checked:inset-ring-2 has-enabled:cursor-pointer motion-reduce:transition-none pointer-coarse:min-h-11",
              // 只在相邻两项均未选中时显示分隔线。
              single && [
                "before:bg-control-border before:absolute before:inset-x-2 before:-top-px before:hidden before:h-px",
                "[label:not(:has(:checked))+&:not(:has(:checked))]:before:block",
              ],
            )}
          >
            <span className="text-muted-foreground group-has-checked:text-brand-accent max-w-1/4 min-w-4 font-medium wrap-anywhere group-has-checked:font-semibold">
              {key}
            </span>
            <span className="min-w-0 flex-1 wrap-anywhere whitespace-pre-wrap">{label}</span>
            <Control
              id={id}
              name={`question-${question.number}`}
              value={key}
              checked={checked}
              className="disabled:checked:text-brand-accent self-center disabled:cursor-default disabled:checked:border-current"
              onChange={() => {
                if (single) {
                  onChange([key]);
                } else {
                  onChange(checked ? values.filter((value) => value !== key) : [...values, key]);
                }
              }}
            />
          </label>
        );
      })}
    </div>
  );
}

type BlankProps = FieldProps<FillBlankQuestion> & {
  marks: boolean[];
  reviewing: boolean;
  lockCorrect: boolean;
};

function Blanks({ question, values, onChange, marks, reviewing, lockCorrect }: BlankProps) {
  return (
    <div className="grid gap-2">
      {question.answer.map((_, index) => {
        const id = `blank-${question.number}-${index}`;
        const label = question.labels?.[index];
        const invalid = reviewing && marks[index] === false;
        const locked = lockCorrect && marks[index];
        return (
          <label
            key={id}
            htmlFor={id}
            className="text-muted-foreground grid min-w-0 gap-0.75 text-sm leading-normal wrap-anywhere"
          >
            <span>
              第 {index + 1} 空{label ? ` · ${label}` : ""}
              {locked ? <span className="text-success"> · 已答对</span> : null}
            </span>
            <Input
              id={id}
              autoComplete="off"
              value={values[index] ?? ""}
              aria-invalid={invalid}
              aria-describedby={invalid ? "answer-message" : undefined}
              disabled={locked}
              className="disabled:border-control-border disabled:bg-background disabled:text-foreground disabled:aria-invalid:border-error text-md h-9 px-2.25 leading-snug disabled:cursor-default dark:h-9"
              onChange={(event) => {
                const value = event.currentTarget.value;
                onChange(
                  question.answer.map((_accepted, i) => (i === index ? value : (values[i] ?? ""))),
                );
              }}
            />
          </label>
        );
      })}
    </div>
  );
}
