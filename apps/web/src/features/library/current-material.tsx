import { Badge } from "@pageloop/ui/components/badge";
import { Banner } from "@pageloop/ui/components/banner";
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
import { Icon } from "@pageloop/ui/components/icon";
import { type ComponentProps, useRef } from "react";
import { Link } from "react-router";
import { ImportFileInput } from "../import/import-file-input";
import { bookDescription, type ImportedQuiz, quizTypeNames } from "../import/prepare-import";
import { useQuizImport } from "../import/use-quiz-import";
import type { practiceSummary } from "../practice/practice-session";
import { type LibraryMaterial, useReaderStore } from "../reader/reader-store";
import { BookCover } from "./book-cover";
import { practiceTarget } from "./practice-target";
import { QuizQuestionTable } from "./quiz-question-table";

type Summary = ReturnType<typeof practiceSummary>;

type MaterialLinkProps = Omit<ComponentProps<typeof Link>, "to" | "onClick"> & {
  materialId: number;
  question?: number;
};

function MaterialLink({ materialId, question, ...props }: MaterialLinkProps) {
  return (
    <Link
      {...props}
      to="/reader"
      onClick={(event) => {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }
        const { openMaterial, jumpToQuestion } = useReaderStore.getState();
        openMaterial(materialId);
        if (question !== undefined) {
          jumpToQuestion(question);
        }
      }}
    />
  );
}

function RecentProgress({ material, summary }: { material: LibraryMaterial; summary: Summary }) {
  const { id, selectedSectionIndex, book, quiz, notes } = material;
  return (
    <p className="text-muted-foreground col-span-2 flex min-h-11.5 flex-wrap items-center gap-x-2 gap-y-1 text-xs font-normal tabular-nums sm:mt-2 sm:min-h-6">
      <span className="max-sm:w-full">
        第 {selectedSectionIndex + 1} / {book.sections.length} {book.format === "PDF" ? "页" : "节"}
        {quiz ? (
          <>
            <span className="mx-2" aria-hidden="true">
              ·
            </span>
            已作答 {summary.completed} / {quiz.questions.length} 题
          </>
        ) : null}
      </span>
      <span>
        <span className="mr-2 hidden sm:inline" aria-hidden="true">
          ·
        </span>
        笔记 {notes.length} 条
      </span>
      {summary.mistakes > 0 ? (
        <Button asChild variant="link" size="xs" shape="pill" className="bg-accent-soft h-6 px-2">
          <MaterialLink materialId={id} state={{ mistakesFor: id }}>
            待订正 {summary.mistakes} 题
          </MaterialLink>
        </Button>
      ) : null}
      {summary.hasDraft ? <Badge variant="neutral">有作答草稿</Badge> : null}
    </p>
  );
}

type CurrentProps = {
  material: LibraryMaterial;
  summary: Summary;
  recent: boolean;
};

export function CurrentMaterial({ material, summary, recent }: CurrentProps) {
  const { id, book, bookFileName, materialName, selectedSectionIndex, quiz } = material;
  const sectionTitle = book.sections[selectedSectionIndex]?.title;
  const isPdf = book.format === "PDF";
  const percentage = Math.round(((selectedSectionIndex + 1) / book.sections.length) * 100);
  const context = recent ? "最近学习" : "所选资料";
  const target = practiceTarget(material, summary);
  const hasRecords = summary.completed > 0 || summary.hasDraft;
  const { importQuiz, loading, error } = useQuizImport(material);
  const picker = useRef<HTMLInputElement>(null);
  const chooseQuiz = () => picker.current?.click();

  return (
    <>
      <section
        aria-label={context}
        className="recent-study bg-practice-surface border-control-border grid items-center gap-2.5 rounded-lg border py-4 sm:min-h-45 sm:gap-x-5.5 sm:gap-y-4 sm:py-5"
      >
        <div className="contents min-w-0 sm:block">
          <div className="min-w-0">
            <p className="text-muted-foreground text-xxs flex items-center gap-2 font-semibold">
              <span className="shrink-0">{context}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate" title={materialName}>
                {materialName}
              </span>
            </p>
            <h2
              className="font-display text-feature mt-1.5 wrap-anywhere max-sm:line-clamp-2 max-sm:text-balance sm:truncate"
              title={sectionTitle}
            >
              {sectionTitle}
            </h2>
          </div>
          <RecentProgress material={material} summary={summary} />
        </div>
        <div className="col-span-2 min-w-0 sm:col-span-1">
          <div className="flex flex-wrap items-center gap-x-1 gap-y-1 md:gap-x-3">
            <Button asChild className="px-3">
              <MaterialLink materialId={id}>
                {recent ? "继续阅读与做题" : "打开学习资料"}
              </MaterialLink>
            </Button>
            {target ? (
              <Button asChild variant="secondary" className="px-3">
                <MaterialLink materialId={id} state={{ practiceFor: id }} question={target.number}>
                  {target.label}
                </MaterialLink>
              </Button>
            ) : null}
            <div className="flex items-center gap-1 max-[440px]:basis-full md:gap-3">
              <Button
                asChild
                variant="link"
                className="text-muted-foreground px-1 font-normal sm:px-1.5"
              >
                <MaterialLink materialId={id} state={{ notesFor: id }}>
                  查看笔记
                </MaterialLink>
              </Button>
              <ImportFileInput
                ref={picker}
                label="选择 JSON 题库"
                kind="quiz"
                disabled={loading}
                onPick={(file) => void importQuiz(file)}
              />
              <Button
                type="button"
                variant="link"
                className="text-muted-foreground px-1 font-normal sm:px-1.5"
                onClick={chooseQuiz}
                disabled={loading}
                aria-describedby={hasRecords ? "replace-quiz-notice" : undefined}
              >
                {loading ? "正在核对…" : quiz ? "更换题库" : "添加题库"}
              </Button>
            </div>
          </div>
        </div>
        <div className="col-start-2 row-start-1 grid place-items-center sm:row-end-3">
          <BookCover id={id} title={book.title} />
        </div>
      </section>
      <section aria-labelledby="files-title">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 id="files-title" className="font-display text-section">
            当前教材配套文件
          </h2>
          {hasRecords ? (
            <p id="replace-quiz-notice" className="text-muted-foreground text-xxs font-normal">
              更换题库会清空作答<span className="hidden sm:inline">、草稿和自评记录</span>
            </p>
          ) : null}
        </div>
        <div className="mt-3.25 grid gap-3 sm:grid-cols-2">
          <MaterialLink materialId={id} className={fileCard}>
            <Icon name="file" size="xl" className="text-brand-accent mx-1" />
            <FileInfo name={bookFileName || book.title} description={bookDescription(book)} />
            <span>{percentage}%</span>
          </MaterialLink>
          {quiz ? (
            <QuizPreview quiz={quiz} isPdf={isPdf} />
          ) : (
            <button type="button" className={fileCard} disabled={loading} onClick={chooseQuiz}>
              <Icon name="square-menu" size="xl" className="mx-1" />
              <FileInfo
                name="添加配套题库"
                description={`选择与教材${isPdf ? "页码或标题" : "小节"}匹配的 JSON 文件`}
              />
              <Icon name="plus" />
            </button>
          )}
        </div>
        {error ? (
          <Banner variant="error" className="mt-3 whitespace-pre-wrap">
            {error}
          </Banner>
        ) : null}
      </section>
    </>
  );
}

const fileCard =
  "border-control-border bg-practice-surface/60 hover:bg-practice-surface focus-visible:outline-brand-accent text-muted-foreground text-xxs flex min-h-16.5 min-w-0 cursor-pointer items-center gap-3 rounded-md border px-3.5 py-2.5 text-left font-normal whitespace-nowrap tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2";

function FileInfo({ name, description }: { name: string; description: string }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <strong className="text-foreground truncate text-sm leading-snug font-semibold" title={name}>
        {name}
      </strong>
      <span className="truncate" title={description}>
        {description}
      </span>
    </span>
  );
}

function QuizPreview({ quiz, isPdf }: { quiz: ImportedQuiz; isPdf: boolean }) {
  const description = quizTypeNames(quiz.questions);
  return (
    <Dialog>
      <DialogTrigger className={fileCard}>
        <Icon name="square-menu" size="xl" className="text-foreground mx-1" />
        <FileInfo name={quiz.fileName} description={`JSON 题库 · ${description}`} />
        <span>{quiz.questions.length} 题</span>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>题目与教材{isPdf ? "页码" : "小节"}</DialogTitle>
          <DialogDescription>
            {quiz.fileName} · 共 {quiz.questions.length} 题
          </DialogDescription>
        </DialogHeader>
        <QuizQuestionTable quiz={quiz} isPdf={isPdf} />
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="secondary">
              关闭
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
