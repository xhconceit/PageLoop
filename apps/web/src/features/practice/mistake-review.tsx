import { type QuizQuestion, questionTypeLabel } from "@pageloop/quiz";
import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import type { RefObject } from "react";
import { studyEmpty, studyFocus, studyScroll } from "../reader/study-styles";
import { referenceText } from "./answer-feedback";
import { QuestionPrompt } from "./practice-question";
import { isMistake, type PracticeAnswer } from "./practice-session";

// 只记录原题号。题干、解析和批改结果始终从当前教材读取。
export type ReviewPage = "list" | number | null;
export type ReviewControls = {
  heading: RefObject<HTMLHeadingElement | null>;
  page: ReviewPage;
  show: (page: ReviewPage) => void;
  retry: (number: number) => void;
};

type ReviewProps = {
  questions: QuizQuestion[];
  answers: Record<number, PracticeAnswer>;
  review: ReviewControls;
  onRead: () => void;
};

export function MistakeReview({ questions, answers, review, onRead }: ReviewProps) {
  const { page, show, retry, heading } = review;
  const question = questions.find((item) => item.number === page);
  const answer = question && answers[question.number];
  return (
    <section
      key={question?.number ?? "list"}
      aria-label="错题回看"
      className={`${studyScroll} min-h-0 flex-1 overflow-y-auto overscroll-contain pt-2 pb-5`}
    >
      <div className="mx-auto w-full max-w-180">
        {question && answer && isMistake(answer) ? (
          <MistakeDetail
            heading={heading}
            question={question}
            answer={answer}
            onBack={() => show("list")}
            onRetry={() => retry(question.number)}
            onRead={onRead}
          />
        ) : (
          <MistakeList
            heading={heading}
            mistakes={questions.filter(({ number }) => isMistake(answers[number]))}
            onSelect={show}
          />
        )}
      </div>
    </section>
  );
}

type MistakeListProps = Pick<ReviewControls, "heading"> & {
  mistakes: QuizQuestion[];
  onSelect: (number: number) => void;
};

function MistakeList({ mistakes, onSelect, heading }: MistakeListProps) {
  return (
    <>
      <h3 ref={heading} tabIndex={-1} className={`${studyFocus} mb-3 text-sm font-semibold`}>
        错题列表 · {mistakes.length} 题待订正
      </h3>
      {mistakes.length ? (
        <ul className="space-y-2.5">
          {mistakes.map((item) => (
            <li key={item.number}>
              <button
                type="button"
                className="bg-background border-control-border hover:border-brand-accent focus-visible:outline-brand-accent flex w-full cursor-pointer items-center gap-3 rounded-md border px-3.5 py-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2"
                onClick={() => onSelect(item.number)}
              >
                <span className="min-w-0 flex-1">
                  <span className="text-muted-foreground block truncate text-xs font-normal">
                    第 {item.number} 题 · {questionTypeLabel(item)} · {item.section}
                  </span>
                  <span className="text-md mt-1.5 line-clamp-3 wrap-anywhere">{item.prompt}</span>
                </span>
                <Icon name="chevron-right" size="sm" className="text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className={studyEmpty}>
          <Icon name="square-check" size="xl" />
          <p>暂无错题</p>
        </div>
      )}
    </>
  );
}

type RecordProps = { question: QuizQuestion; answer: PracticeAnswer };
type DetailProps = RecordProps &
  Pick<ReviewControls, "heading"> & {
    onBack: () => void;
    onRetry: () => void;
    onRead: () => void;
  };

function MistakeDetail({ question, answer, onBack, onRetry, onRead, heading }: DetailProps) {
  return (
    <>
      <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs font-normal">
        <Button type="button" size="sm" variant="link" className="pl-0" onClick={onBack}>
          <Icon name="chevron-left" size="sm" />
          错题列表
        </Button>
        <span>
          第 {question.number} 题 · {questionTypeLabel(question)}
        </span>
        <span className="truncate" title={question.section}>
          {question.section}
        </span>
      </div>
      <QuestionPrompt ref={heading}>{question.prompt}</QuestionPrompt>
      <AnswerRecord question={question} answer={answer} />
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button type="button" shape="pill" onClick={onRetry}>
          {answer.retrying ? "继续作答" : "重新作答"}
        </Button>
        {question.sectionStartLine !== null ? (
          <Button type="button" variant="link" onClick={onRead}>
            <Icon name="book" size="sm" />
            回看原文
          </Button>
        ) : (
          <span className="text-muted-foreground text-xs">独立练习</span>
        )}
      </div>
    </>
  );
}

function submittedText(question: QuizQuestion, value: string | string[]) {
  if (typeof value === "string") {
    return value;
  }
  if ("options" in question) {
    return value.map((key) => `${key}　${question.options[key]}`).join("\n");
  }
  return value.map((text, index) => `第 ${index + 1} 空　${text}`).join("\n");
}

const resultLabels = { correct: "答对", incorrect: "答错" };

function AnswerRecord({ question, answer }: RecordProps) {
  const { submitted, history } = answer;
  if (submitted === null) {
    return null;
  }
  return (
    <>
      <dl className="bg-background border-control-border text-md space-y-1 rounded-md border px-3.5 py-3 leading-relaxed wrap-anywhere">
        <dt className="text-muted-foreground text-xs font-semibold">我的作答</dt>
        <dd className="whitespace-pre-wrap">{submittedText(question, submitted)}</dd>
        <dt className="text-muted-foreground border-control-border mt-3 border-t pt-3 text-xs font-semibold">
          参考答案
        </dt>
        <dd className="whitespace-pre-wrap">
          {"answer" in question ? referenceText(question) : question.referenceAnswer}
        </dd>
        {"explanation" in question && question.explanation ? (
          <>
            <dt className="text-muted-foreground mt-3 text-xs font-semibold">解析</dt>
            <dd className="whitespace-pre-wrap">{question.explanation}</dd>
          </>
        ) : null}
      </dl>
      {history?.length ? (
        <details className="text-muted-foreground mt-3 text-sm font-normal">
          <summary className="focus-visible:outline-brand-accent cursor-pointer">
            历史作答（{history.length} 次）
          </summary>
          <ol className="space-y-3 pt-2">
            {history.map(({ round, submitted: previous, result }) => (
              <li key={round}>
                <p className="text-xs">
                  第 {round} 次 · {result ? resultLabels[result] : "未自评"}
                </p>
                <p className="text-foreground mt-1 wrap-anywhere whitespace-pre-wrap">
                  {submittedText(question, previous)}
                </p>
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </>
  );
}
