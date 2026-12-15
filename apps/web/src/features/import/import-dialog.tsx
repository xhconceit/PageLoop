import { Button } from "@pageloop/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@pageloop/ui/components/dialog";
import { Input } from "@pageloop/ui/components/input";
import { type ReactElement, useEffect, useMemo, useState } from "react";
import { useNavigate, useOutletContext } from "react-router";
import quizExample from "../../../../../examples/路由选择入门.json?raw";
import quizTemplate from "../../../../../examples/路由选择入门-混合题库.json?url";
import type { AppShellContext } from "../../layouts/app-shell";
import { useReaderStore } from "../reader/reader-store";
import { BatchPicker, FilePicker } from "./file-picker";
import { bookLength, independentSummary, quizTypeNames, savedFiles } from "./prepare-import";
import { useImportDraft } from "./use-import-draft";

export function ImportDialog({ children }: { children: ReactElement }) {
  const { importDialogOpen, setImportDialogOpen } = useOutletContext<AppShellContext>();
  useEffect(() => () => setImportDialogOpen(false), [setImportDialogOpen]);

  return (
    <Dialog open={importDialogOpen} onOpenChange={setImportDialogOpen}>
      <DialogTrigger
        asChild
        aria-keyshortcuts="Control+O Meta+O"
        title="导入学习资料（Ctrl+O / ⌘O）"
      >
        {children}
      </DialogTrigger>
      <DialogContent aria-describedby={undefined} className="gap-0 overflow-hidden p-0 sm:p-0">
        <ImportForm open={importDialogOpen} onClose={() => setImportDialogOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

type Draft = ReturnType<typeof useImportDraft>;

function importStatus({ error, pending, book }: Pick<Draft, "error" | "pending" | "book">) {
  if (error) {
    return "请检查文件";
  }
  if (pending) {
    return book ? "正在核对题库…" : "正在读取教材…";
  }
  if (!book) {
    return "等待选择教材";
  }
  return "准备就绪";
}

function ImportForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const replaceBook = useReaderStore((state) => state.replaceBook);
  const [dragging, setDragging] = useState(false);
  const draft = useImportDraft(open);
  const { files, book, quiz, name, ready } = draft;

  return (
    <form
      className="flex min-h-0 flex-col"
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("Files")) {
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
          setDragging(true);
        }
      }}
      onDragLeave={(event) => {
        const target = event.relatedTarget;
        if (!(target instanceof Node) || !event.currentTarget.contains(target)) {
          setDragging(false);
        }
      }}
      onDrop={(event) => {
        const transfer = event.dataTransfer;
        if (!transfer.types.includes("Files")) {
          return;
        }
        event.preventDefault();
        setDragging(false);
        if (Array.from(transfer.items).some((item) => item.webkitGetAsEntry?.()?.isDirectory)) {
          draft.rejectFiles("请拖入文件，文件夹无法导入。");
        } else if (!transfer.files.length) {
          draft.rejectFiles("未收到可读取的文件，请用「选择文件」重新选择。");
        } else {
          void draft.selectMultiple(transfer.files);
        }
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (!open || !ready || !book || !files.book) {
          return;
        }
        onClose();
        replaceBook(book, { fileName: files.book.name, name, quiz });
        void navigate("/reader");
      }}
    >
      <DialogHeader className="border-control-border xs:px-5.5 xs:pt-4 shrink-0 border-b px-4 pt-3.5 pb-3">
        <DialogTitle>导入学习资料</DialogTitle>
      </DialogHeader>
      <div className="min-h-0 overflow-y-auto overscroll-contain">
        <BatchPicker
          dragging={dragging}
          onSelect={(selection) => void draft.selectMultiple(selection)}
          error={draft.errorField === "selection" ? draft.error : undefined}
        />
        <div className="xs:gap-4.25 xs:px-5.5 xs:py-5 grid grid-cols-1 gap-4 p-4">
          <ImportPickers draft={draft} />
          <label className="xs:flex-row xs:items-center xs:gap-3 flex flex-col gap-1.25">
            <span className="xs:w-17 shrink-0 text-sm font-medium">资料名称</span>
            <Input
              value={name}
              onChange={(event) => draft.setName(event.currentTarget.value)}
              placeholder="选填，默认使用教材标题"
            />
          </label>
        </div>
      </div>
      <DialogFooter className="border-control-border bg-practice-surface xs:px-5.5 shrink-0 border-t px-4 py-3">
        <span className="text-muted-foreground text-xxs mr-auto font-normal" role="status">
          {importStatus(draft)}
        </span>
        <DialogClose asChild>
          <Button type="button" variant="secondary">
            取消
          </Button>
        </DialogClose>
        <Button type="submit" disabled={!ready}>
          开始学习
        </Button>
      </DialogFooter>
    </form>
  );
}

// 只在独立练习提示首次出现时滚动，编辑资料名称时保留当前位置。
function revealGrouping(element: HTMLSpanElement | null) {
  element?.scrollIntoView({ block: "nearest" });
}

function ImportPickers({
  draft,
}: {
  draft: Pick<Draft, "files" | "book" | "quiz" | "select" | "errorField" | "error">;
}) {
  const { files, book, quiz, select, errorField, error } = draft;
  const materials = useReaderStore((state) => state.materials);
  // 输入资料名和拖放文件期间复用已有教材、题库列表及其同名编号。
  const { savedBooks, savedQuizzes } = useMemo(() => savedFiles(materials), [materials]);
  const unit = book?.format === "PDF" ? "页码" : "小节";
  const independent = quiz && independentSummary(quiz.questions);
  return (
    <>
      <FilePicker
        kind="book"
        error={errorField === "book" ? error : undefined}
        file={files.book}
        saved={savedBooks}
        onSelect={(file) => void select({ book: file })}
        hint={
          book
            ? `已识别 ${bookLength(book)} · 已生成${unit}目录`
            : "PDF（含扫描版）、DOCX、EPUB 或 TXT"
        }
      />
      <FilePicker
        kind="quiz"
        error={errorField === "quiz" ? error : undefined}
        file={files.quiz}
        saved={savedQuizzes}
        onSelect={(file) => void select({ quiz: file })}
        hint={
          quiz ? (
            <>
              已校验 {quiz.questions.length} 道题目
              <span className="inline-block">（{quizTypeNames(quiz.questions)}）</span>
              {independent ? (
                <span ref={revealGrouping} className="block scroll-mb-2">
                  {independent.description}
                </span>
              ) : null}
            </>
          ) : (
            "选填，支持 JSON 文件"
          )
        }
      >
        <a
          href={quizTemplate}
          download="PageLoop-题库模板.json"
          title="《路由选择入门》的单选、多选、填空、简答和论述题示例"
          className="hover:text-brand-accent focus-visible:outline-brand-accent inline-block underline underline-offset-2"
        >
          下载题库模板
        </a>
        <details className="inline">
          <summary className="hover:text-brand-accent focus-visible:outline-brand-accent ml-2.5 inline-block cursor-pointer underline underline-offset-2">
            查看题库格式示例
          </summary>
          <p className="mt-2">
            section 可填教材的完整小节标题或 PDF 页码（如「第 1 页」）。
            也可以自定义章节名，无法唯一匹配教材的题目会按章节名分组，供你独立练习。
          </p>
          <pre className="bg-practice-surface mt-2 rounded-sm p-3 font-mono wrap-anywhere whitespace-pre-wrap">
            {quizExample.trim()}
          </pre>
        </details>
      </FilePicker>
    </>
  );
}
