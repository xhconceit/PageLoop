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
import { useRef } from "react";
import { Link } from "react-router";
import { ImportFileInput } from "../import/import-file-input";
import type { ImportedQuiz } from "../import/prepare-import";
import { useMaterialImport } from "../import/use-material-import";
import { QuizQuestionTable } from "../reader/quiz-import-summary";
import type { LibraryMaterial } from "../reader/reader-store";
import { BookCover } from "./book-cover";

export function CurrentMaterial({ material }: { material: LibraryMaterial }) {
  const { id, book, bookFileName, materialName, selectedSectionIndex, quiz } = material;
  const sectionTitle = book.sections[selectedSectionIndex]?.title;
  const percentage = Math.round(((selectedSectionIndex + 1) / book.sections.length) * 100);
  const { importFile, loading, error } = useMaterialImport();
  const picker = useRef<HTMLInputElement>(null);
  const chooseQuiz = () => picker.current?.click();

  return (
    <>
      <section
        aria-label="最近学习"
        className="recent-study bg-practice-surface border-control-border grid items-center gap-2.5 rounded-lg border py-4 sm:min-h-45 sm:gap-5.5 sm:py-5"
      >
        <div className="min-w-0">
          <p className="text-muted-foreground text-xxs flex items-center gap-2">
            <span className="shrink-0">最近学习</span>
            <span aria-hidden="true">·</span>
            <span className="truncate" title={materialName}>
              {materialName}
            </span>
          </p>
          <h2
            className="font-display text-feature mt-1.5 line-clamp-2 wrap-anywhere"
            title={sectionTitle}
          >
            {sectionTitle}
          </h2>
          <p className="text-muted-foreground mt-2 flex flex-wrap items-center gap-x-2 text-xs font-normal tabular-nums">
            <span>
              第 {selectedSectionIndex + 1} / {book.sections.length} 节
            </span>
            {quiz ? (
              <span>
                <span className="mr-2" aria-hidden="true">
                  ·
                </span>
                配套题库共 {quiz.questions.length} 题
              </span>
            ) : null}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1">
            <Button asChild className="px-3">
              <Link to="/reader">继续阅读与做题</Link>
            </Button>
            <ImportFileInput
              ref={picker}
              label="选择 JSON 题库"
              kind="quiz"
              disabled={Boolean(loading)}
              onPick={(file) => void importFile(file, "quiz")}
            />
            <Button
              type="button"
              variant="link"
              className="text-muted-foreground px-1.5 font-normal"
              onClick={chooseQuiz}
              disabled={Boolean(loading)}
            >
              {loading ? "正在核对…" : quiz ? "更换题库" : "添加题库"}
            </Button>
          </div>
        </div>
        <div className="grid place-items-center">
          <BookCover id={id} title={book.title} />
        </div>
      </section>
      <section aria-labelledby="files-title">
        <h2 id="files-title" className="font-display text-section">
          当前教材配套文件
        </h2>
        <div className="mt-3.25 grid gap-3 sm:grid-cols-2">
          <Link to="/reader" className={fileCard}>
            <Icon name="file" size="xl" className="text-brand-accent mx-1" />
            <FileInfo
              name={bookFileName || book.title}
              description={`TXT 教材 · ${book.sections.length} 个小节`}
            />
            <span>{percentage}%</span>
          </Link>
          {quiz ? (
            <QuizPreview quiz={quiz} />
          ) : (
            <button
              type="button"
              className={fileCard}
              disabled={Boolean(loading)}
              onClick={chooseQuiz}
            >
              <Icon name="square-menu" size="xl" className="mx-1" />
              <FileInfo name="添加配套题库" description="选择与教材小节匹配的 JSON 文件" />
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
      <span className="truncate">{description}</span>
    </span>
  );
}

function QuizPreview({ quiz }: { quiz: ImportedQuiz }) {
  return (
    <Dialog>
      <DialogTrigger className={fileCard}>
        <Icon name="square-menu" size="xl" className="text-foreground mx-1" />
        <FileInfo name={quiz.fileName} description="JSON 题库 · 简答题" />
        <span>{quiz.questions.length} 题</span>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>题目与教材小节</DialogTitle>
          <DialogDescription>
            {quiz.fileName} · 共 {quiz.questions.length} 题
          </DialogDescription>
        </DialogHeader>
        <QuizQuestionTable quiz={quiz} />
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
