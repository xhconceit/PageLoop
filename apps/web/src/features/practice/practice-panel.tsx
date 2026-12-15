import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { Pager } from "@pageloop/ui/components/pager";
import { Select } from "@pageloop/ui/components/select";
import { cn } from "@pageloop/ui/lib/utils";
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

const pagerStyles = cn(
  "text-muted-foreground gap-0.5",
  "**:data-[slot=button]:h-8.5 **:data-[slot=button]:w-7.5 **:data-[slot=button]:pointer-coarse:size-10",
  "**:data-[slot=button]:border-0 **:data-[slot=button]:bg-transparent",
  "**:data-[slot=button]:enabled:not-aria-disabled:hover:bg-control-border **:data-[slot=button]:enabled:not-aria-disabled:hover:text-foreground",
);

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
  return (
    <PracticeQuestions
      material={material}
      quiz={quiz}
      summary={summary}
      onRead={onRead}
      heading={review.heading}
    />
  );
}

type QuestionsProps = Pick<ContentProps, "onRead" | "summary"> &
  Pick<ReviewControls, "heading"> & {
    material: Pick<LibraryMaterial, "book" | "selectedSectionIndex" | "practice">;
    quiz: NonNullable<LibraryMaterial["quiz"]>;
  };

function PracticeQuestions({
  material,
  quiz,
  summary,
  onRead,
  heading: headingRef,
}: QuestionsProps) {
  const { book, practice, selectedSectionIndex: index } = material;
  const pdf = book.format === "PDF";
  const unit = pdf ? "页" : "节";
  const selectQuestion = useReaderStore((state) => state.selectQuestion);
  const jumpToQuestion = useReaderStore((state) => state.jumpToQuestion);
  const selectSection = useReaderStore((state) => state.selectSection);
  // 只在主动跳题或继续作答后聚焦新挂载的题干，翻页和初次打开保留原焦点。
  const focusNextPrompt = useRef(false);
  const attachHeading = useCallback(
    (node: HTMLHeadingElement | null) => {
      headingRef.current = node;
      if (node && focusNextPrompt.current) {
        focusNextPrompt.current = false;
        node.focus({ preventScroll: true });
      }
    },
    [headingRef],
  );
  // 从无题小节进入后，空状态按钮和只有一个目标的章节选择器都会消失。
  const enterSection = useCallback(
    (target: number) => {
      focusNextPrompt.current = true;
      selectSection(target);
    },
    [selectSection],
  );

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
          onSelect={sections.length === 1 ? enterSection : selectSection}
        />
        {question ? (
          <Pager
            aria-label={`本${unit}题目`}
            page={page}
            total={questions.length}
            onPageChange={selectQuestion}
            className={cn(
              pagerStyles,
              "shrink-0 **:data-[slot=pager-status]:-order-1",
              "**:data-[slot=pager-status]:text-xxs **:data-[slot=pager-status]:font-normal",
            )}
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
        <NoQuestions unit={unit} next={next} previous={previous} onSelect={enterSection} />
      )}
      <PracticeFooter
        unit={unit}
        previous={previous}
        next={next}
        onSelect={selectSection}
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
  onSelect: (index: number) => void;
};

const SectionPicker = memo(function SectionMenu({
  pdf,
  title,
  index,
  sections,
  hasQuestions,
  onSelect,
}: PickerProps) {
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
        onChange={(event) => onSelect(Number(event.currentTarget.value))}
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

type SectionProps = {
  unit: string;
  previous: SectionLink | undefined;
  next: SectionLink | undefined;
  onSelect: (index: number) => void;
};

function NoQuestions({ unit, previous, next, onSelect }: SectionProps) {
  const nearest = next ?? previous;
  return (
    <div className={`${studyEmpty} flex-1`}>
      <Icon name="square-check" size="xl" />
      <p>本{unit}暂无练习</p>
      {nearest ? (
        <Button type="button" variant="link" onClick={() => onSelect(nearest.index)}>
          前往{next ? "下一" : "上一"}个有练习的{unit === "页" ? "页面" : "小节"}
        </Button>
      ) : null}
    </div>
  );
}

type FooterProps = SectionProps & {
  mastered: number;
  total: number;
};

function PracticeFooter({ previous, next, mastered, total, unit, onSelect }: FooterProps) {
  const directions = [
    { label: `上一${unit}练习`, icon: "chevron-left", target: previous },
    { label: `下一${unit}练习`, icon: "chevron-right", target: next },
  ] as const;
  return (
    <footer className="text-muted-foreground md-plus:min-h-12 flex min-h-10 shrink-0 items-center justify-between gap-2 text-xs font-normal">
      <span role="status" className="tabular-nums">
        全书已掌握 {mastered} / {total} 题
      </span>
      <nav
        aria-label={unit === "页" ? "练习页码" : "练习章节"}
        className={`${pagerStyles} flex items-center`}
      >
        {/* 到达首尾后保留当前焦点，后续 Tab 跳过不可用的方向。 */}
        {directions.map(({ label, icon, target }) => (
          <Button
            key={icon}
            type="button"
            aria-label={label}
            title={target?.title ?? label}
            variant="tool"
            shape="circle"
            size="sm"
            aria-disabled={!target}
            tabIndex={target ? undefined : -1}
            onClick={() => target && onSelect(target.index)}
          >
            <Icon name={icon} size="sm" />
          </Button>
        ))}
      </nav>
    </footer>
  );
}
