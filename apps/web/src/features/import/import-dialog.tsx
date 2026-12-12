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
import { type ReactElement, useRef, useState } from "react";
import { useNavigate } from "react-router";
import quizExample from "../../../../../examples/路由选择入门.json?raw";
import { useReaderStore } from "../reader/reader-store";
import { FilePicker } from "./file-picker";
import { useImportDraft } from "./use-import-draft";

export function ImportDialog({ children }: { children: ReactElement }) {
  return (
    <Dialog>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent aria-describedby={undefined} className="gap-0 p-0 sm:p-0">
        <DialogHeader className="border-control-border border-b px-5.5 pt-4 pb-3">
          <DialogTitle>导入学习资料</DialogTitle>
        </DialogHeader>
        <ImportForm />
      </DialogContent>
    </Dialog>
  );
}

function ImportForm() {
  const navigate = useNavigate();
  const replaceBook = useReaderStore((state) => state.replaceBook);
  const picker = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const { files, book, quiz, name, setName, error, pending, ready, select, selectMultiple } =
    useImportDraft();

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
    if (!name.trim()) {
      return "请填写资料名称";
    }
    return "准备就绪";
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready || !book || !files.book) {
          return;
        }
        replaceBook(book, { fileName: files.book.name, name, quiz });
        void navigate("/reader");
      }}
    >
      <div className="px-5.5 pt-3.5">
        <input
          type="file"
          accept=".txt,.json"
          aria-label="同时选择教材和题库"
          multiple
          hidden
          ref={picker}
          onChange={(event) => {
            if (event.currentTarget.files) {
              selectMultiple(event.currentTarget.files);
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
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            selectMultiple(event.dataTransfer.files);
          }}
        >
          将 TXT 教材或 JSON 题库拖放到此处
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-4 px-5.5 py-5">
        <FilePicker kind="book" file={files.book} onSelect={(file) => void select({ book: file })}>
          {book ? `已识别 ${book.sections.length} 个小节` : "支持 UTF-8 编码的 TXT 文件"}
        </FilePicker>
        <FilePicker
          kind="quiz"
          file={files.quiz}
          onSelect={(file) => void select({ quiz: file })}
          onClear={() => void select({ quiz: null })}
        >
          <span>{quiz ? `已校验 ${quiz.questions.length} 道题目` : "选填，支持 JSON 文件"}</span>
          <details className="inline">
            <summary className="hover:text-brand-accent focus-visible:outline-brand-accent ml-2 inline cursor-pointer underline underline-offset-2">
              查看题库格式示例
            </summary>
            <pre className="bg-practice-surface mt-2 rounded-sm p-3 font-mono wrap-anywhere whitespace-pre-wrap">
              {quizExample.trim()}
            </pre>
          </details>
        </FilePicker>
        <label className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
          <span className="shrink-0 text-sm font-medium sm:w-17">资料名称</span>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            placeholder="默认使用教材标题"
          />
        </label>
        {error ? (
          <Banner variant="error">
            <span className="whitespace-pre-wrap">{error}</span>
          </Banner>
        ) : null}
      </div>
      <DialogFooter className="border-control-border bg-practice-surface border-t px-5.5 py-3">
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
