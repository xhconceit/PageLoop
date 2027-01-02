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
import { useState } from "react";
import type { CatalogInfo } from "../../data/state/material";
import { useStudyStore } from "../../data/state/study-store";
import { MaterialLoader } from "../../shared/components/material-loader";
import { bookDescription, independentDescription } from "../../shared/materials/material-label";
import { type CatalogMaterial, readingPosition } from "./catalog-entries";
import { MaterialLink } from "./material-link";
import { QuizQuestionTable } from "./quiz-question-table";

type MaterialFilesProps = {
  material: CatalogMaterial;
  info: CatalogInfo;
  error: string;
  errorId: string;
  loading: boolean;
  onChoose: () => void;
  onDismiss: () => void;
};

export function MaterialFiles({
  material,
  info: book,
  error,
  errorId,
  loading,
  onChoose,
  onDismiss,
}: MaterialFilesProps) {
  const { id, bookFileName, quiz } = material;
  return (
    <section aria-labelledby="files-title">
      <FilesHeading error={error} errorId={errorId} onDismiss={onDismiss} />
      <div className="mt-3.25 grid gap-3 sm:grid-cols-2">
        <MaterialLink materialId={id} className={fileCard}>
          <Icon name="file" size="xl" className="text-brand-accent mx-1" />
          <FileInfo name={bookFileName || book.title} description={bookDescription(book)} />
          <span>{readingPosition(material, book)}</span>
        </MaterialLink>
        {quiz ? (
          <QuizPreview material={material} info={book} />
        ) : (
          <button
            type="button"
            className={fileCard}
            disabled={loading}
            onClick={onChoose}
            aria-describedby={error ? errorId : undefined}
          >
            <Icon name="square-menu" size="xl" className="mx-1" />
            <FileInfo name="添加配套题库" description="选择 JSON 文件，章节不同也可练习" />
            <Icon name="plus" />
          </button>
        )}
      </div>
    </section>
  );
}

function FilesHeading({
  error,
  errorId,
  onDismiss,
}: Pick<MaterialFilesProps, "error" | "errorId" | "onDismiss">) {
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
          <Banner id={errorId} variant="error" className="min-w-0 flex-1 px-2 py-1">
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

function QuizPreview({ material, info: current }: Pick<MaterialFilesProps, "material" | "info">) {
  // 预览时若恰好完成题库更换，文件名、题量和题目应在下次打开时一起更新。
  const [preview, setPreview] = useState<{ fileName: string; info: CatalogInfo } | null>(null);
  const quiz = material.quiz;
  if (!quiz) {
    return null;
  }
  const info = preview?.info ?? current;
  const isPdf = info.format === "PDF";
  const description = info.questionTypes;
  const independent = independentDescription(info.independentCount, info.questionCount);
  const location = independent ? "练习分组" : `教材${isPdf ? "页码" : "小节"}`;
  return (
    <Dialog
      open={preview !== null}
      onOpenChange={(open) => setPreview(open ? { fileName: quiz.fileName, info: current } : null)}
    >
      <DialogTrigger className={fileCard}>
        <Icon name="square-menu" size="xl" className="text-foreground mx-1" />
        <FileInfo name={quiz.fileName} description={`JSON 题库 · ${description}`} />
        <span className="flex flex-col items-end gap-0.5">
          <span>{info.questionCount} 题</span>
          {independent ? (
            <span>
              {independent.count === info.questionCount
                ? "独立练习"
                : `独立 ${independent.count} 题`}
            </span>
          ) : null}
        </span>
      </DialogTrigger>
      <DialogContent className="gap-3.5 overflow-hidden p-4 sm:p-6">
        <DialogHeader className="shrink-0 flex-row items-center justify-between">
          <DialogTitle>题目与{location}</DialogTitle>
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
            {preview?.fileName ?? quiz.fileName} · 共 {info.questionCount} 题
            {independent ? <span className="block">{independent.description}</span> : null}
          </DialogDescription>
          {preview ? <PreviewQuestions id={material.id} isPdf={isPdf} location={location} /> : null}
        </section>
      </DialogContent>
    </Dialog>
  );
}

function PreviewQuestions({
  id,
  isPdf,
  location,
}: {
  id: number;
  isPdf: boolean;
  location: string;
}) {
  // 每次打开只取一次预览来源。保存后可以释放教材，不打断已显示的题库。
  const [source] = useState(() => {
    const item = useStudyStore.getState().materials.find((entry) => entry.id === id);
    if (!item?.quiz) {
      return null;
    }
    return item.book ? item.quiz : item;
  });
  if (!source) {
    return null;
  }
  return "questions" in source ? (
    <QuizQuestionTable quiz={source} isPdf={isPdf} location={location} />
  ) : (
    <MaterialLoader entry={source}>
      {(quiz) => <QuizQuestionTable quiz={quiz} isPdf={isPdf} location={location} />}
    </MaterialLoader>
  );
}
