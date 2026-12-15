import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { Pager } from "@pageloop/ui/components/pager";
import { Select } from "@pageloop/ui/components/select";
import { memo, useCallback, useMemo, useRef } from "react";
import { Link } from "react-router";
import { type LibraryMaterial, sourceLabel, useReaderStore } from "../reader/reader-store";
import { retainScrollPosition } from "../reader/retain-scroll-position";
import { studyEmpty, studyPanel, studyScroll } from "../reader/study-styles";
import { MistakeReview, type ReviewControls } from "./mistake-review";
import {
  nextPracticeStep,
  practiceSections,
  questionsInSection,
  type SectionLink,
  sectionPage,
} from "./practice-navigation";
import { PracticeQuestion } from "./practice-question";
import { practiceSummary } from "./practice-session";

const pagerStyles =
  "text-muted-foreground gap-0.5 [&>button]:h-8.5 [&>button]:w-7.5 [&>button]:border-0 [&>button]:bg-transparent [&>button]:pointer-coarse:size-10 [&>button:enabled:hover]:bg-control-border [&>button:enabled:hover]:text-foreground";

type PanelProps = {
  material: Pick<LibraryMaterial, "book" | "selectedSectionIndex" | "quiz" | "practice">;
  hidden: boolean;
  onRead: () => void;
  review: ReviewControls;
};

export function PracticePanel({ material, hidden, onRead, review }: PanelProps) {
  const { quiz, practice } = material;
  const summary = practiceSummary(practice, quiz?.questions.length ?? 0);
  const reviewing = review.page !== null;
  return (
    <section id="practice" aria-label="配套练习" hidden={hidden} className={studyPanel}>
      {/* 抽屉的顶部已有练习切换按钮，错题入口与它同排。 */}
      <div className="md-plus:static md-plus:h-12.5 absolute top-0 right-14 flex h-14 shrink-0 items-center gap-2">
        <h2 className="md-plus:flex text-md hidden flex-1 items-center gap-2 font-semibold">
          <Icon name="square-check" className="text-brand-accent" />
          配套练习
        </h2>
        {quiz ? (
          <Button
            type="button"
            size="sm"
            variant="link"
            className={
              reviewing || summary.mistakes
                ? "font-normal"
                : "dark:text-muted-foreground dark:hover:text-foreground font-normal"
            }
            onClick={() => review.show(reviewing ? null : "list")}
          >
            {reviewing ? "返回练习" : `错题回看（${summary.mistakes}）`}
          </Button>
        ) : null}
      </div>
      <PracticeBody material={material} review={review} onRead={onRead} summary={summary} />
    </section>
  );
}

type ContentProps = Omit<PanelProps, "hidden"> & {
  summary: ReturnType<typeof practiceSummary>;
};

function PracticeBody({ material, summary, review, onRead }: ContentProps) {
  const { quiz, practice } = material;
  if (!quiz) {
    return (
      <div className={studyEmpty}>
        <Icon name="square-check" size="xl" />
        <p>尚未添加配套题库</p>
        <Button asChild variant="link" size="sm">
          <Link to="/">前往资料库添加题库</Link>
        </Button>
      </div>
    );
  }
  if (review.page !== null) {
    return (
      <MistakeReview
        questions={quiz.questions}
        answers={practice.answers}
        review={review}
        onRead={onRead}
      />
    );
  }
  return <PracticeQuestions material={material} quiz={quiz} summary={summary} onRead={onRead} />;
}

type QuestionsProps = Pick<ContentProps, "onRead" | "summary"> & {
  material: Pick<LibraryMaterial, "book" | "selectedSectionIndex" | "practice">;
  quiz: NonNullable<LibraryMaterial["quiz"]>;
};

function PracticeQuestions({ material, quiz, summary, onRead }: QuestionsProps) {
  const { book, practice, selectedSectionIndex: index } = material;
  const pdf = book.format === "PDF";
  const unit = pdf ? "页" : "节";
  const selectQuestion = useReaderStore((state) => state.selectQuestion);
  const jumpToQuestion = useReaderStore((state) => state.jumpToQuestion);
  // 只在主动跳题或继续作答后聚焦新挂载的题干，翻页和初次打开保留原焦点。
  const focusNextPrompt = useRef(false);
  const attachHeading = useCallback((node: HTMLHeadingElement | null) => {
    if (node && focusNextPrompt.current) {
      focusNextPrompt.current = false;
      node.focus({ preventScroll: true });
    }
  }, []);

  const sections = useMemo(() => practiceSections(book, quiz.questions), [book, quiz]);
  const section = book.sections[index];
  const questions = useMemo(
    () => (section ? questionsInSection(quiz.questions, section.startLine) : []),
    [quiz, section],
  );
  if (!section) {
    return null;
  }
  const page = sectionPage(practice.pages, section.startLine);
  const question = questions[page - 1];
  const previous = sections.findLast((item) => item.index < index);
  const next = sections.find((item) => item.index > index);

  const { mastered, finished } = summary;
  const step =
    question &&
    nextPracticeStep(
      quiz.questions,
      practice.answers,
      question.number,
      questions[page]?.number ?? next?.firstNumber,
    );

  function jump(questionNumber: number) {
    focusNextPrompt.current = true;
    jumpToQuestion(questionNumber);
  }

  return (
    <>
      <div className="text-muted-foreground mx-auto flex min-h-8.5 w-full max-w-180 shrink-0 items-center justify-between gap-3 text-xs font-normal">
        <SectionPicker
          pdf={pdf}
          title={section.title}
          index={index}
          sections={sections}
          hasQuestions={Boolean(question)}
        />
        {question ? (
          <Pager
            aria-label={`本${unit}题目`}
            page={page}
            total={questions.length}
            onPageChange={selectQuestion}
            className={`${pagerStyles} [&>span]:text-xxs shrink-0 [&>span]:-order-1 [&>span]:font-normal`}
            labels={{
              previous: "上一题",
              next: "下一题",
              status: (current, total) => `本${unit} ${current} / ${total}`,
            }}
          />
        ) : null}
      </div>
      {question ? (
        <section
          key={question.number}
          ref={retainScrollPosition}
          aria-label="练习内容"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: 长题干和作答需要允许键盘独立滚动。
          tabIndex={0}
          className={`${studyScroll} max-md-plus:@container-size -mx-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 pt-0.5 pb-5`}
        >
          <PracticeQuestion
            location={sourceLabel(book, index)}
            heading={attachHeading}
            question={question}
            questions={questions}
            answers={practice.answers}
            onJump={jump}
            advance={step ? { resume: step.resume, go: () => jump(step.number) } : undefined}
            finished={finished}
            onRead={onRead}
          />
        </section>
      ) : (
        <NoQuestions unit={unit} next={next} previous={previous} />
      )}
      <PracticeFooter
        unit={unit}
        previous={previous}
        next={next}
        mastered={mastered}
        total={quiz.questions.length}
      />
    </>
  );
}

type PickerProps = Pick<SectionLink, "title" | "index"> & {
  pdf: boolean;
  sections: SectionLink[];
  hasQuestions: boolean;
};

const SectionPicker = memo(function SectionMenu({
  pdf,
  title,
  index,
  sections,
  hasQuestions,
}: PickerProps) {
  const selectSection = useReaderStore((state) => state.selectSection);
  if (hasQuestions && sections.length === 1) {
    return (
      <span className="truncate" title={title}>
        {title}
      </span>
    );
  }
  return (
    <div className="min-w-0 flex-1">
      <Select
        aria-label={pdf ? "选择页码" : "选择章节"}
        title={title}
        value={String(index)}
        onChange={(event) => selectSection(Number(event.currentTarget.value))}
        className="text-muted-foreground hover:text-foreground h-8 justify-start gap-1 border-0 bg-transparent px-0 focus:ring-0 focus-visible:ring-2"
      >
        {!hasQuestions ? <option value={index}>{title}</option> : null}
        {sections.map((item) => (
          <option key={item.startLine} value={item.index}>
            {item.title}
          </option>
        ))}
      </Select>
    </div>
  );
});

function NoQuestions({ unit, previous, next }: Pick<FooterProps, "unit" | "previous" | "next">) {
  const selectSection = useReaderStore((state) => state.selectSection);
  const nearest = next ?? previous;
  return (
    <div className={`${studyEmpty} flex-1`}>
      <Icon name="square-check" size="xl" />
      <p>本{unit}暂无练习</p>
      {nearest ? (
        <Button type="button" variant="link" onClick={() => selectSection(nearest.index)}>
          前往{next ? "下一" : "上一"}个有练习的{unit === "页" ? "页面" : "小节"}
        </Button>
      ) : null}
    </div>
  );
}

type FooterProps = {
  unit: string;
  previous: SectionLink | undefined;
  next: SectionLink | undefined;
  mastered: number;
  total: number;
};

function PracticeFooter({ previous, next, mastered, total, unit }: FooterProps) {
  const selectSection = useReaderStore((state) => state.selectSection);
  return (
    <footer className="text-muted-foreground md-plus:min-h-12 flex min-h-10 shrink-0 items-center justify-between gap-2 text-xs font-normal">
      <span role="status" className="tabular-nums">
        全书已掌握 {mastered} / {total} 题
      </span>
      <nav
        aria-label={unit === "页" ? "练习页码" : "练习章节"}
        className={`${pagerStyles} flex items-center`}
      >
        <Button
          type="button"
          aria-label={`上一${unit}练习`}
          title={previous?.title ?? `上一${unit}练习`}
          variant="tool"
          shape="circle"
          size="sm"
          disabled={!previous}
          onClick={() => previous && selectSection(previous.index)}
        >
          <Icon name="chevron-left" size="sm" />
        </Button>
        <Button
          type="button"
          aria-label={`下一${unit}练习`}
          title={next?.title ?? `下一${unit}练习`}
          variant="tool"
          shape="circle"
          size="sm"
          disabled={!next}
          onClick={() => next && selectSection(next.index)}
        >
          <Icon name="chevron-right" size="sm" />
        </Button>
      </nav>
    </footer>
  );
}
