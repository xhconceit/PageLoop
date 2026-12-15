import { Badge } from "@pageloop/ui/components/badge";
import { Banner } from "@pageloop/ui/components/banner";
import { Button } from "@pageloop/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@pageloop/ui/components/dialog";
import { Icon } from "@pageloop/ui/components/icon";
import { type ComponentProps, type Ref, useRef } from "react";
import { Link } from "react-router";
import { ImportFileInput } from "../import/import-file-input";
import { bookDescription, type ImportedQuiz, quizTypeNames } from "../import/prepare-import";
import { useQuizImport } from "../import/use-quiz-import";
import type { practiceSummary } from "../practice/practice-session";
import { type LibraryMaterial, useReaderStore } from "../reader/reader-store";
import { BookCover } from "./book-cover";
import { readingPosition } from "./catalog-entries";
import { practiceTarget } from "./practice-target";
import { QuizQuestionTable } from "./quiz-question-table";
import { QuizReplacementDialog } from "./quiz-replacement-dialog";
import { RemoveMaterialDialog } from "./remove-material-dialog";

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

function RecentProgress({
  material,
  summary,
  multiple,
}: Pick<CurrentProps, "material" | "summary" | "multiple">) {
  const { id, quiz, notes } = material;
  return (
    <p className="text-muted-foreground col-span-full flex min-h-11.5 flex-wrap items-center gap-x-2 gap-y-1 text-xs font-normal tabular-nums sm:mt-2 sm:min-h-6">
      <span className="max-sm:w-full">
        {readingPosition(material)}
        {quiz ? (
          <>
            <span className="mx-2" aria-hidden="true">
              ·
            </span>
            已作答 {summary.completed} / {quiz.questions.length} 题
          </>
        ) : null}
      </span>
      {!multiple && quiz ? (
        <span>
          <span className="mr-2 hidden sm:inline" aria-hidden="true">
            ·
          </span>
          已掌握 {summary.mastered} / {quiz.questions.length} 题
        </span>
      ) : null}
      <span>
        <span className={!multiple && quiz ? "mr-2" : "mr-2 hidden sm:inline"} aria-hidden="true">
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
  label: string;
  summary: Summary;
  recent: boolean;
  multiple: boolean;
  ref: Ref<HTMLElement>;
};

export function QuickActions({
  material,
  summary,
  label,
}: Pick<CurrentProps, "material" | "summary" | "label">) {
  const target = practiceTarget(material, summary);
  const { id } = material;
  return (
    <fieldset aria-label="所选资料操作" className="flex min-w-0 flex-1 items-center gap-1 sm:gap-3">
      <strong className="mr-auto truncate text-sm" title={label}>
        {label}
      </strong>
      <Button asChild size="sm">
        <MaterialLink materialId={id}>打开</MaterialLink>
      </Button>
      {target ? (
        <Button asChild size="sm" variant="secondary">
          <MaterialLink materialId={id} question={target.number} state={{ practiceFor: id }}>
            练习
          </MaterialLink>
        </Button>
      ) : null}
      <Button asChild size="sm" variant="link">
        <MaterialLink materialId={id} state={{ notesFor: id }}>
          笔记
        </MaterialLink>
      </Button>
    </fieldset>
  );
}

function readingAction(recent: boolean, quiz: ImportedQuiz | null) {
  if (!recent) {
    return "打开学习资料";
  }
  return quiz ? "继续阅读与做题" : "继续阅读";
}

function quizAction(loading: boolean, quiz: ImportedQuiz | null) {
  if (loading) {
    return "正在核对…";
  }
  return quiz ? "更换题库" : "添加题库";
}

export function CurrentMaterial({ material, label, summary, recent, multiple, ref }: CurrentProps) {
  const { id, book, selectedSectionIndex, quiz } = material;
  const sectionTitle = book.sections[selectedSectionIndex]?.title;
  const context = recent ? "最近学习" : "所选资料";
  const target = practiceTarget(material, summary);
  const hasRecords = summary.completed > 0 || summary.hasDraft;
  const { importQuiz, loading, error, dismiss, pending, confirmReplacement } = useQuizImport(
    material,
    hasRecords,
  );
  const picker = useRef<HTMLInputElement>(null);
  const changeButton = useRef<HTMLButtonElement>(null);
  const chooseQuiz = () => picker.current?.click();
  const restoreFocus = () => changeButton.current?.focus();

  return (
    <>
      <section
        ref={ref}
        aria-label={context}
        className="bg-practice-surface border-control-border xs:grid-cols-4 grid grid-cols-3 items-center gap-2.5 rounded-lg border p-4 sm:min-h-45 sm:gap-x-5.5 sm:gap-y-4 sm:px-6 sm:py-5 md:px-7 lg:px-9 xl:px-11"
      >
        <div className="col-span-full -my-1.5 flex min-w-0 items-center justify-between gap-2">
          <p className="text-muted-foreground text-xxs flex min-w-0 items-center gap-2 font-semibold">
            <span className="shrink-0">{context}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate" title={label}>
              {label}
            </span>
          </p>
          <RemoveMaterialDialog material={material} label={label} disabled={loading} />
        </div>
        <div className="contents min-w-0 sm:col-span-3 sm:block">
          {/* 切换资料时为小节标题预留两行，避免列表和双击目标移位。 */}
          <h2
            data-multiple={multiple || undefined}
            className="font-display xs:col-span-3 col-span-2 line-clamp-2 min-w-0 text-4xl text-balance wrap-anywhere sm:data-multiple:min-h-18.5 sm:data-multiple:content-center lg:data-multiple:min-h-22.5 xl:data-multiple:min-h-24"
            title={sectionTitle}
          >
            {sectionTitle}
          </h2>
          <RecentProgress material={material} summary={summary} multiple={multiple} />
        </div>
        <div className="col-span-full min-w-0 sm:col-span-3">
          <div className="flex flex-wrap items-center gap-x-1 gap-y-1 md:gap-x-3">
            <Button asChild className="px-3">
              <MaterialLink id="library-open" materialId={id}>
                {readingAction(recent, quiz)}
              </MaterialLink>
            </Button>
            {target ? (
              <Button asChild variant="secondary" className="px-3">
                <MaterialLink materialId={id} state={{ practiceFor: id }} question={target.number}>
                  {target.label}
                </MaterialLink>
              </Button>
            ) : null}
            <div className="max-xs:basis-full flex items-center gap-1 md:gap-3">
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
                ref={changeButton}
                type="button"
                variant="link"
                className="text-muted-foreground px-1 font-normal sm:px-1.5"
                onClick={chooseQuiz}
                disabled={loading}
                title={hasRecords ? replacementNotice : undefined}
                aria-description={hasRecords ? replacementNotice : undefined}
              >
                {quizAction(loading, quiz)}
                {hasRecords ? <Icon name="info" size="sm" /> : null}
              </Button>
            </div>
          </div>
        </div>
        <div className="-col-start-2 row-start-2 grid place-items-center sm:row-end-4">
          <BookCover id={id} title={book.title} />
        </div>
      </section>
      <MaterialFiles
        material={material}
        error={error}
        loading={loading}
        onChoose={chooseQuiz}
        onDismiss={() => {
          dismiss();
          restoreFocus();
        }}
      />
      {pending ? (
        <QuizReplacementDialog
          material={material}
          nextQuiz={pending}
          completed={summary.completed}
          onCancel={dismiss}
          onConfirm={confirmReplacement}
          restoreFocus={restoreFocus}
        />
      ) : null}
    </>
  );
}

const replacementNotice = "更换题库前会请你确认是否清空作答、草稿和自评记录";

type MaterialFilesProps = {
  material: LibraryMaterial;
  error: string;
  loading: boolean;
  onChoose: () => void;
  onDismiss: () => void;
};

function MaterialFiles({ material, error, loading, onChoose, onDismiss }: MaterialFilesProps) {
  const { id, book, bookFileName, quiz } = material;
  const isPdf = book.format === "PDF";
  const location = isPdf ? "页码或标题" : "小节";
  return (
    <section aria-labelledby="files-title">
      <FilesHeading error={error} onDismiss={onDismiss} />
      <div className="mt-3.25 grid gap-3 sm:grid-cols-2">
        <MaterialLink materialId={id} className={fileCard}>
          <Icon name="file" size="xl" className="text-brand-accent mx-1" />
          <FileInfo name={bookFileName || book.title} description={bookDescription(book)} />
          <span>{readingPosition(material)}</span>
        </MaterialLink>
        {quiz ? (
          <QuizPreview quiz={quiz} isPdf={isPdf} />
        ) : (
          <button type="button" className={fileCard} disabled={loading} onClick={onChoose}>
            <Icon name="square-menu" size="xl" className="mx-1" />
            <FileInfo name="添加配套题库" description={`选择与教材${location}匹配的 JSON 文件`} />
            <Icon name="plus" />
          </button>
        )}
      </div>
    </section>
  );
}

function FilesHeading({ error, onDismiss }: { error: string; onDismiss: () => void }) {
  // 双击资料时，第一次点击就会切换教材并清除报错。提示与标题共用一行，避免列表移位。
  return (
    <div className="flex h-7 items-center gap-3">
      <h2
        id="files-title"
        className={error ? "font-display shrink-0 text-xl max-sm:sr-only" : "font-display text-xl"}
      >
        当前教材配套文件
      </h2>
      {error ? (
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <Banner variant="error" className="min-w-0 flex-1 px-2 py-1">
            <div className="max-h-9 overflow-y-auto leading-4.5 whitespace-pre-wrap">{error}</div>
          </Banner>
          <Button
            type="button"
            variant="link"
            size="sm"
            aria-label="关闭题库错误提示"
            onClick={onDismiss}
          >
            关闭
          </Button>
        </div>
      ) : null}
    </div>
  );
}

// 名称预留两行，窄屏下题型也可换行。切换资料后列表仍留在原处，方便双击打开。
const fileCard =
  "border-control-border bg-practice-surface/60 hover:bg-practice-surface focus-visible:outline-brand-accent text-muted-foreground text-xxs flex h-22 min-w-0 cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-left font-normal whitespace-nowrap tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 lg:h-18 lg:gap-3 lg:px-3.5";

function FileInfo({ name, description }: { name: string; description: string }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <strong
        className="text-foreground max-h-10 overflow-y-auto text-sm leading-5 font-semibold wrap-anywhere whitespace-normal"
        title={name}
      >
        {name}
      </strong>
      <span
        className="leading-4 text-balance wrap-anywhere break-keep whitespace-normal lg:truncate"
        title={description}
      >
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
      <DialogContent className="gap-3.5 overflow-hidden p-4 sm:p-6">
        <DialogHeader className="shrink-0 flex-row items-center justify-between">
          <DialogTitle>题目与教材{isPdf ? "页码" : "小节"}</DialogTitle>
          <DialogClose asChild>
            <Button
              type="button"
              variant="tool"
              shape="circle"
              size="sm"
              aria-label="关闭"
              className="hover:bg-practice-surface border-0 bg-transparent"
            >
              <Icon name="x" />
            </Button>
          </DialogClose>
        </DialogHeader>
        <section
          aria-label="题库预览"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: 键盘用户需在表格滚动区使用方向键和 End。
          tabIndex={0}
          className="focus-visible:outline-brand-accent min-h-0 overflow-y-auto overscroll-contain rounded-xs focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <DialogDescription>
            {quiz.fileName} · 共 {quiz.questions.length} 题
          </DialogDescription>
          <QuizQuestionTable quiz={quiz} isPdf={isPdf} />
        </section>
      </DialogContent>
    </Dialog>
  );
}
