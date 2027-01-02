import { Banner } from "@pageloop/ui/components/banner";
import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import type { CatalogInfo } from "../../../data/state/material";
import { bookDescription } from "../../../shared/materials/material-label";
import { type CatalogMaterial, readingPosition } from "../catalog/catalog-entries";
import { MaterialLink } from "../material-link";
import { QuizPreview } from "../quiz/quiz-preview";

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
          <QuizPreview materialId={id} fileName={quiz.fileName} info={book}>
            <button type="button" className={fileCard}>
              <Icon name="square-menu" size="xl" className="text-foreground mx-1" />
              <FileInfo name={quiz.fileName} description={`JSON 题库 · ${book.questionTypes}`} />
              <span className="flex flex-col items-end gap-0.5">
                <span>{book.questionCount} 题</span>
                {book.independentCount > 0 ? (
                  <span>
                    {book.independentCount === book.questionCount
                      ? "独立练习"
                      : `独立 ${book.independentCount} 题`}
                  </span>
                ) : null}
              </span>
            </button>
          </QuizPreview>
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
