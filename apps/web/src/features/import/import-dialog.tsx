import { Banner } from "@pageloop/ui/components/banner";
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
import { type ReactElement, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useOutletContext } from "react-router";
import quizExample from "../../../../../examples/路由选择入门.json?raw";
import quizTemplate from "../../../../../examples/路由选择入门-混合题库.json?url";
import type { AppShellContext } from "../../layouts/app-shell";
import { useReaderStore } from "../reader/reader-store";
import { FilePicker } from "./file-picker";
import { bookLength, fileAccept, quizTypeNames, savedFiles } from "./prepare-import";
import { useImportDraft } from "./use-import-draft";

export function ImportDialog({ children }: { children: ReactElement }) {
  const { importDialogOpen, setImportDialogOpen } = useOutletContext<AppShellContext>();
  useEffect(() => () => setImportDialogOpen(false), [setImportDialogOpen]);

  return (
    <Dialog open={importDialogOpen} onOpenChange={setImportDialogOpen}>
      <DialogTrigger
        asChild
        id="library-import"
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

function ImportError({ message }: { message: string }) {
  const banner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (message) {
      banner.current?.scrollIntoView({ block: "nearest" });
    }
  }, [message]);

  return (
    <Banner
      variant="error"
      ref={banner}
      className="mt-2 scroll-mt-20 scroll-mb-2 items-start whitespace-pre-wrap"
    >
      {message}
    </Banner>
  );
}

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
      inert={!open}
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
        <BatchPicker dragging={dragging} draft={draft} />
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

function BatchPicker({
  dragging,
  draft,
}: {
  dragging: boolean;
  draft: Pick<Draft, "selectMultiple" | "errorField" | "error">;
}) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <div className="xs:px-5.5 xs:pt-3.5 px-4 pt-3">
      <input
        type="file"
        accept={`${fileAccept.book},${fileAccept.quiz}`}
        aria-label="同时选择教材和题库"
        multiple
        hidden
        ref={picker}
        onChange={(event) => {
          if (event.currentTarget.files) {
            void draft.selectMultiple(event.currentTarget.files);
          }
          event.currentTarget.value = "";
        }}
      />
      <Button
        type="button"
        variant="secondary"
        className="bg-practice-surface text-muted-foreground hover:bg-accent-soft data-[dragging=true]:border-brand-accent data-[dragging=true]:bg-accent-soft h-auto w-full border-dashed p-3 text-sm font-normal whitespace-normal"
        data-dragging={dragging}
        onClick={() => picker.current?.click()}
      >
        {dragging ? (
          "松开以选用文件"
        ) : (
          <span>
            点击选择或拖放教材<span className="max-sm:hidden">（PDF/DOCX/EPUB/TXT）</span>和 JSON
            题库
          </span>
        )}
      </Button>
      {draft.errorField === "selection" ? <ImportError message={draft.error} /> : null}
    </div>
  );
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
  return (
    <>
      <FilePicker
        kind="book"
        error={errorField === "book" ? <ImportError message={error} /> : null}
        file={files.book}
        saved={savedBooks}
        onSelect={(file) => void select({ book: file })}
        hint={
          book ? `已识别 ${bookLength(book)} · 已生成${unit}目录` : "文字版 PDF、DOCX、EPUB 或 TXT"
        }
      />
      <FilePicker
        kind="quiz"
        error={errorField === "quiz" ? <ImportError message={error} /> : null}
        file={files.quiz}
        saved={savedQuizzes}
        onSelect={(file) => void select({ quiz: file })}
        hint={
          quiz ? (
            <>
              已校验 {quiz.questions.length} 道题目
              <span className="inline-block">（{quizTypeNames(quiz.questions)}）</span>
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
          {book?.format === "PDF" ? (
            <p className="mt-2">PDF 题目的 section 可填页码（如「第 1 页」）或完整小节标题。</p>
          ) : null}
          <pre className="bg-practice-surface mt-2 rounded-sm p-3 font-mono wrap-anywhere whitespace-pre-wrap">
            {quizExample.trim()}
          </pre>
        </details>
      </FilePicker>
    </>
  );
}
