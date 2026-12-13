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
import { type ReactElement, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate, useOutletContext } from "react-router";
import quizExample from "../../../../../examples/路由选择入门.json?raw";
import quizTemplate from "../../../../../examples/路由选择入门-混合题库.json?url";
import type { AppShellContext } from "../../layouts/app-shell";
import { materialLabels } from "../library/material-label";
import { useReaderStore } from "../reader/reader-store";
import { FilePicker } from "./file-picker";
import { bookLength, fileAccept, quizTypeNames } from "./prepare-import";
import { useImportDraft } from "./use-import-draft";

export function ImportDialog({ children }: { children: ReactElement }) {
  const { setImporting } = useOutletContext<AppShellContext>();
  useEffect(() => () => setImporting(false), [setImporting]);

  return (
    <Dialog onOpenChange={setImporting}>
      <DialogTrigger
        asChild
        id="library-import"
        aria-keyshortcuts="Control+O Meta+O"
        title="导入学习资料（Ctrl+O / ⌘O）"
      >
        {children}
      </DialogTrigger>
      <DialogContent aria-describedby={undefined} className="gap-0 overflow-hidden p-0 sm:p-0">
        <ImportForm />
      </DialogContent>
    </Dialog>
  );
}

function ImportForm() {
  const navigate = useNavigate();
  const replaceBook = useReaderStore((state) => state.replaceBook);
  const materials = useReaderStore((state) => state.materials);
  const labelFor = materialLabels(materials);
  const savedBooks = materials.map(({ id, materialName, bookFileName, book: source }) => ({
    id,
    materialName: labelFor({ id, materialName }),
    name: bookFileName || source.title,
    source,
  }));
  const savedQuizzes = materials.flatMap(({ id, materialName, quiz: saved }) =>
    saved?.source
      ? [
          {
            id,
            materialName: labelFor({ id, materialName }),
            name: saved.fileName,
            source: saved.source,
          },
        ]
      : [],
  );
  const picker = useRef<HTMLInputElement>(null);
  const errorBanner = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const {
    files,
    book,
    quiz,
    name,
    setName,
    error,
    errorField,
    pending,
    ready,
    select,
    selectMultiple,
    rejectFiles,
  } = useImportDraft();

  useLayoutEffect(() => {
    if (error) {
      errorBanner.current?.scrollIntoView({ block: "nearest" });
    }
  }, [error]);

  const alert = error ? (
    <Banner
      variant="error"
      ref={errorBanner}
      className="mt-2 scroll-mt-20 scroll-mb-2 items-start whitespace-pre-wrap"
    >
      {error}
    </Banner>
  ) : null;

  function status() {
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
          rejectFiles("请拖入文件，文件夹无法导入。");
        } else if (!transfer.files.length) {
          rejectFiles("未收到可读取的文件，请用「选择文件」重新选择。");
        } else {
          void selectMultiple(transfer.files);
        }
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready || !book || !files.book) {
          return;
        }
        replaceBook(book, { fileName: files.book.name, name, quiz });
        void navigate("/reader");
      }}
    >
      <DialogHeader className="border-control-border shrink-0 border-b px-4 pt-3.5 pb-3 min-[441px]:px-5.5 min-[441px]:pt-4">
        <DialogTitle>导入学习资料</DialogTitle>
      </DialogHeader>
      <div className="min-h-0 overflow-y-auto overscroll-contain">
        <div className="px-4 pt-3 min-[441px]:px-5.5 min-[441px]:pt-3.5">
          <input
            type="file"
            accept={`${fileAccept.book},${fileAccept.quiz}`}
            aria-label="同时选择教材和题库"
            multiple
            hidden
            ref={picker}
            onChange={(event) => {
              if (event.currentTarget.files) {
                void selectMultiple(event.currentTarget.files);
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
                点击选择或拖放教材<span className="max-sm:hidden">（PDF/DOCX/EPUB/TXT）</span>和
                JSON 题库
              </span>
            )}
          </Button>
          {errorField === "selection" ? alert : null}
        </div>
        <div className="grid grid-cols-1 gap-4 p-4 min-[441px]:gap-4.25 min-[441px]:px-5.5 min-[441px]:py-5">
          <FilePicker
            kind="book"
            error={errorField === "book" ? alert : null}
            file={files.book}
            saved={savedBooks}
            onSelect={(file) => void select({ book: file })}
            hint={
              book
                ? `已识别 ${bookLength(book)} · 已生成${book.format === "PDF" ? "页码" : "小节"}目录`
                : "文字版 PDF、DOCX、EPUB 或 TXT"
            }
          />
          <FilePicker
            kind="quiz"
            error={errorField === "quiz" ? alert : null}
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
          <label className="flex flex-col gap-1.25 min-[441px]:flex-row min-[441px]:items-center min-[441px]:gap-3">
            <span className="shrink-0 text-sm font-medium min-[441px]:w-17">资料名称</span>
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="选填，默认使用教材标题"
            />
          </label>
        </div>
      </div>
      <DialogFooter className="border-control-border bg-practice-surface shrink-0 border-t px-4 py-3 min-[441px]:px-5.5">
        <span className="text-muted-foreground text-xxs mr-auto font-normal" role="status">
          {status()}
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
