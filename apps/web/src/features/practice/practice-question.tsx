import { type QuizQuestion, questionTypeLabel } from "@pageloop/quiz";
import { Button } from "@pageloop/ui/components/button";
import { Select } from "@pageloop/ui/components/select";
import type { ReactNode, Ref } from "react";
import { ObjectiveAnswer } from "./objective-answer";
import { isFinished, type PracticeAnswer } from "./practice-session";
import { WrittenAnswer } from "./written-answer";

export type Advance = { resume: boolean; go: () => void };

type PromptProps = {
  id: string;
  ref?: Ref<HTMLHeadingElement>;
  children: string;
};

export function QuestionPrompt({ id, ref, children }: PromptProps) {
  return (
    <h3
      id={id}
      ref={ref}
      tabIndex={-1}
      className="mt-1 mb-3.75 text-base leading-relaxed font-semibold text-pretty wrap-anywhere whitespace-pre-wrap outline-none sm:text-lg sm:leading-relaxed"
    >
      {children}
    </h3>
  );
}

export type AnswerProps<T extends QuizQuestion> = {
  question: T;
  answer: PracticeAnswer | undefined;
  advance: Advance | undefined;
  finished: boolean;
  read: ReactNode;
};

type QuestionProps = {
  location: string;
  heading: Ref<HTMLHeadingElement>;
  question: QuizQuestion;
  questions: QuizQuestion[];
  answers: Record<number, PracticeAnswer>;
  onJump: (page: number) => void;
  advance: Advance | undefined;
  finished: boolean;
  onRead: () => void;
};

export function PracticeQuestion({
  location,
  heading,
  question,
  questions,
  answers,
  onJump,
  advance,
  finished,
  onRead,
}: QuestionProps) {
  const { number, prompt } = question;
  const answer = answers[number];
  const comparing = !("answer" in question) && answer?.submitted != null && !answer.retrying;
  const read = (
    <Button
      type="button"
      variant="link"
      size="sm"
      className="dark:text-muted-foreground dark:hover:text-foreground font-normal"
      onClick={onRead}
    >
      {answer?.result === "incorrect" ? "回看原文" : "回到教材原文"}
    </Button>
  );
  const controls = { answer, advance, finished, read };

  return (
    <div className="mx-auto w-full max-w-180">
      <div className="text-muted-foreground flex min-h-6 flex-wrap items-center gap-1 text-xs font-normal sm:gap-x-2">
        <span>
          {questionTypeLabel(question)}
          {comparing ? " · 自评对照" : ""}
        </span>
        <span aria-hidden="true" className="bg-muted-foreground/50 size-0.75 rounded-full" />
        <span>
          <span className="hidden sm:inline">教材</span>
          {location}
        </span>
        <div className="ml-auto min-w-0">
          {questions.length > 1 ? (
            <Select
              aria-label="跳转到题目"
              title="跳转到其他题目"
              value={String(number)}
              className="text-muted-foreground hover:text-foreground h-6 gap-1 border-0 bg-transparent pr-1 pl-0 focus:ring-0 focus-visible:ring-2 dark:h-6"
              onChange={(event) => onJump(event.currentTarget.selectedIndex + 1)}
            >
              {questions.map((item) => (
                <option key={item.number} value={item.number}>
                  {item.number === number
                    ? `题库第 ${number} 题`
                    : `第 ${item.number} 题${isFinished(answers[item.number]) ? " ✓" : ""}`}
                </option>
              ))}
            </Select>
          ) : (
            <span>题库第 {number} 题</span>
          )}
        </div>
      </div>
      <QuestionPrompt id="practice-prompt" ref={heading}>
        {prompt}
      </QuestionPrompt>
      {"answer" in question ? (
        <ObjectiveAnswer question={question} {...controls} />
      ) : (
        <WrittenAnswer question={question} {...controls} />
      )}
    </div>
  );
}
