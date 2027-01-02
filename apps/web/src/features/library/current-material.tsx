import type { practiceSummary } from "@pageloop/quiz/practice";
import { Badge } from "@pageloop/ui/components/badge";
import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { type Ref, useId, useLayoutEffect, useRef } from "react";
import { ImportFileInput } from "../../components/import-file-input";
import { persistence } from "../../data/persistence/persistence";
import type { CatalogInfo } from "../../data/state/material";
import { fileAccept } from "../../shared/materials/file-accept";
import { useQuizImport } from "../import/use-quiz-import";
import { BookCover } from "./book-cover";
import { type CatalogMaterial, readingPosition } from "./catalog-entries";
import { MaterialFiles } from "./material-files";
import { MaterialLink } from "./material-link";
import type { practiceTarget } from "./practice-target";
import { QuizReplacementDialog } from "./quiz-replacement-dialog";
import { RemoveMaterialDialog } from "./remove-material-dialog";

type Summary = ReturnType<typeof practiceSummary>;

function RecentProgress({
  material,
  info,
  summary,
  multiple,
}: Pick<CurrentProps, "material" | "info" | "summary" | "multiple">) {
  const { id, quiz, noteCount } = material;
  return (
    <p className="text-muted-foreground col-span-full flex min-h-11.5 flex-wrap items-center gap-x-2 gap-y-1 text-xs font-normal tabular-nums sm:mt-2 sm:min-h-6">
      <span className="max-sm:w-full">
        {readingPosition(material, info)}
        {quiz ? (
          <>
            <span className="mx-2" aria-hidden="true">
              ·
            </span>
            已作答 {summary.completed} / {info.questionCount} 题
          </>
        ) : null}
      </span>
      {!multiple && quiz ? (
        <span>
          <span className="mr-2 hidden sm:inline" aria-hidden="true">
            ·
          </span>
          已掌握 {summary.mastered} / {info.questionCount} 题
        </span>
      ) : null}
      <span>
        <span className={!multiple && quiz ? "mr-2" : "mr-2 hidden sm:inline"} aria-hidden="true">
          ·
        </span>
        笔记 {noteCount} 条
      </span>
      {summary.mistakes > 0 ? (
        <Button asChild variant="link" size="xs" shape="pill" className="bg-accent-soft h-6 px-2">
          <MaterialLink materialId={id} entry={{ panel: "mistakes" }}>
            待订正 {summary.mistakes} 题
          </MaterialLink>
        </Button>
      ) : null}
      {summary.hasDraft ? <Badge variant="neutral">有作答草稿</Badge> : null}
    </p>
  );
}

type CurrentProps = {
  material: CatalogMaterial;
  info: CatalogInfo;
  label: string;
  summary: Summary;
  target: ReturnType<typeof practiceTarget>;
  recent: boolean;
  multiple: boolean;
  ref: Ref<HTMLElement>;
  openLink: Ref<HTMLAnchorElement>;
  onUnavailable: () => void;
};

export function QuickActions({
  material,
  label,
  target,
}: Pick<CurrentProps, "material" | "label" | "target">) {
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
          <MaterialLink materialId={id} entry={{ panel: "practice", question: target.number }}>
            练习
          </MaterialLink>
        </Button>
      ) : null}
      <Button asChild size="sm" variant="link">
        <MaterialLink materialId={id} entry={{ panel: "notes" }}>
          笔记
        </MaterialLink>
      </Button>
    </fieldset>
  );
}

function readingAction(recent: boolean, quiz: CatalogMaterial["quiz"]) {
  if (!recent) {
    return "打开学习资料";
  }
  return quiz ? "继续阅读与做题" : "继续阅读";
}

function quizAction(loading: boolean, quiz: CatalogMaterial["quiz"]) {
  if (loading) {
    return "正在核对…";
  }
  return quiz ? "更换题库" : "添加题库";
}

export function CurrentMaterial({
  material,
  info,
  label,
  summary,
  target,
  recent,
  multiple,
  ref,
  openLink,
  onUnavailable,
}: CurrentProps) {
  const { id, quiz } = material;
  const sectionTitle = info.sectionTitle;
  const context = recent ? "最近学习" : "所选资料";
  const hasRecords = summary.completed > 0 || summary.hasDraft;
  const replacementNotice = "更换题库前会请你确认是否清空作答、草稿和自评记录";
  const { importQuiz, loading, error, dismiss, pending, confirmReplacement } = useQuizImport(
    id,
    hasRecords,
  );
  // 核对时保留尚未保存的编辑，避免回执提前释放正在确认的原题库。
  const replacing = loading || pending !== null;
  useLayoutEffect(() => {
    if (replacing) {
      persistence.keepMaterial(id);
      return () => persistence.keepMaterial(null);
    }
  }, [id, replacing]);

  const picker = useRef<HTMLInputElement>(null);
  const changeButton = useRef<HTMLButtonElement>(null);
  const chooseQuiz = () => picker.current?.click();
  const errorId = useId();

  function restoreFocus() {
    if (changeButton.current) {
      changeButton.current.focus();
    } else {
      // 新题库可能不再匹配当前筛选条件，原来的资料卡已经卸载。
      onUnavailable();
    }
  }

  return (
    <>
      <section
        ref={ref}
        aria-label={context}
        className="bg-practice-surface border-control-border xs:grid-cols-4 grid grid-cols-3 items-center gap-2.5 rounded-lg border p-4 sm:min-h-45 sm:gap-x-5.5 sm:gap-y-4 sm:px-6 sm:py-5"
      >
        <div className="col-span-full flex min-w-0 items-center justify-between gap-2">
          <p className="text-muted-foreground text-xxs flex min-w-0 items-center gap-2 font-semibold">
            <span className="shrink-0">{context}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate" title={label}>
              {label}
            </span>
          </p>
          <RemoveMaterialDialog
            material={material}
            label={label}
            disabled={loading}
            onRemoved={onUnavailable}
          />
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
          <RecentProgress info={info} material={material} summary={summary} multiple={multiple} />
        </div>
        <div className="col-span-full min-w-0 sm:col-span-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-2 md:gap-x-3">
            <Button asChild className="px-3">
              <MaterialLink ref={openLink} materialId={id}>
                {readingAction(recent, quiz)}
              </MaterialLink>
            </Button>
            {target ? (
              <Button asChild variant="secondary" className="px-3">
                <MaterialLink
                  materialId={id}
                  entry={{ panel: "practice", question: target.number }}
                >
                  {target.label}
                </MaterialLink>
              </Button>
            ) : null}
            <div className="max-xs:basis-full flex items-center gap-1.5 md:gap-3">
              <Button
                asChild
                variant="link"
                className="text-muted-foreground hover:text-foreground px-1 font-normal sm:px-1.5"
              >
                <MaterialLink materialId={id} entry={{ panel: "notes" }}>
                  查看笔记
                </MaterialLink>
              </Button>
              <ImportFileInput
                ref={picker}
                label="选择 JSON 题库"
                accept={fileAccept.quiz}
                disabled={loading}
                onPick={(file) => {
                  // 添加成功后文件卡会变为题库预览，提前把焦点留在持续存在的入口。
                  changeButton.current?.focus({ preventScroll: true });
                  void importQuiz(file);
                }}
              />
              <Button
                ref={changeButton}
                type="button"
                variant="link"
                className="text-muted-foreground hover:text-foreground px-1 font-normal sm:px-1.5"
                onClick={chooseQuiz}
                aria-disabled={loading || undefined}
                aria-describedby={error ? errorId : undefined}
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
          <BookCover id={id} title={info.title} />
        </div>
      </section>
      <MaterialFiles
        info={info}
        material={material}
        error={error}
        errorId={errorId}
        loading={loading}
        onChoose={chooseQuiz}
        onDismiss={() => {
          dismiss();
          restoreFocus();
        }}
      />
      {pending ? (
        <QuizReplacementDialog
          replacement={pending}
          completed={summary.completed}
          onCancel={dismiss}
          onConfirm={confirmReplacement}
          restoreFocus={restoreFocus}
        />
      ) : null}
    </>
  );
}
