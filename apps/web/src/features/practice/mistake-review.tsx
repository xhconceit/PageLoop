import { type QuizQuestion, questionTypeLabel } from "@pageloop/quiz";
import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { referenceText } from "./answer-feedback";
import type { PracticeAnswer } from "./practice-session";

export type ReviewPage = "list" | QuizQuestion | null;
export type ReviewControls = {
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
  const { page, show, retry } = review;
  const mistakes = questions.filter(({ number }) => answers[number]?.result === "incorrect");
  const question = page === "list" ? null : page;
  const answer = question && answers[question.number];
  return (
    <section
      key={question?.number ?? "list"}
      aria-label="错题回看"
      className="study-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain pt-2 pb-5"
    >
      <div className="study-panel-content">
        {question && answer ? (
          <>
            <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs font-normal">
              <Button
                type="button"
                size="sm"
                variant="link"
                className="pl-0"
                onClick={() => show("list")}
              >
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
            <h3
              id="review-heading"
              tabIndex={-1}
              className="mt-1.5 mb-4 text-lg leading-relaxed wrap-anywhere whitespace-pre-wrap outline-none"
            >
              {question.prompt}
            </h3>
            <AnswerRecord question={question} answer={answer} />
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button type="button" shape="pill" onClick={() => retry(question.number)}>
                {answer.retrying ? "继续作答" : "重新作答"}
              </Button>
              <Button type="button" variant="link" onClick={onRead}>
                <Icon name="book" size="sm" />
                回看原文
              </Button>
            </div>
          </>
        ) : (
          <>
            <h3
              id="review-heading"
              tabIndex={-1}
              className="mb-3 text-sm font-semibold outline-none"
            >
              错题列表 · {mistakes.length} 题待订正
            </h3>
            {mistakes.length ? (
              <ul className="space-y-2.5">
                {mistakes.map((item) => (
                  <li key={item.number}>
                    <button
                      type="button"
                      className="bg-background border-control-border hover:border-brand-accent focus-visible:outline-brand-accent flex w-full cursor-pointer items-center gap-3 rounded-md border px-3.5 py-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2"
                      onClick={() => show(item)}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="text-muted-foreground block truncate text-xs font-normal">
                          第 {item.number} 题 · {questionTypeLabel(item)} · {item.section}
                        </span>
                        <span className="mt-1.5 line-clamp-3 text-base wrap-anywhere">
                          {item.prompt}
                        </span>
                      </span>
                      <Icon name="chevron-right" size="sm" className="text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="study-empty">
                <Icon name="square-check" size="xl" />
                <p>暂无错题</p>
              </div>
            )}
          </>
        )}
      </div>
    </section>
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

function AnswerRecord({ question, answer }: { question: QuizQuestion; answer: PracticeAnswer }) {
  const { submitted, history } = answer;
  if (submitted === null) {
    return null;
  }
  return (
    <>
      <dl className="bg-background border-control-border space-y-1 rounded-md border px-3.5 py-3 text-base leading-relaxed wrap-anywhere">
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
            {history.map((attempt, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: 轮次即本题历史作答的标识。
              <li key={index}>
                <p className="text-xs">
                  第 {index + 1} 次 ·{" "}
                  {attempt.result === null
                    ? "未自评"
                    : attempt.result === "correct"
                      ? "答对"
                      : "答错"}
                </p>
                <p className="text-foreground mt-1 wrap-anywhere whitespace-pre-wrap">
                  {submittedText(question, attempt.submitted)}
                </p>
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </>
  );
}
