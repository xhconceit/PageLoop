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
import { type ReactElement, useState } from "react";
import { MaterialLoader } from "../../../components/material-loader";
import type { CatalogInfo } from "../../../data/state/material";
import { useStudyStore } from "../../../data/state/study-store";
import { independentDescription } from "../../../shared/materials/material-label";
import { QuizQuestionTable } from "./quiz-question-table";

type QuizPreviewProps = {
  materialId: number;
  fileName: string;
  info: CatalogInfo;
  children: ReactElement;
};

export function QuizPreview({ materialId, fileName, info: current, children }: QuizPreviewProps) {
  // 预览时若恰好完成题库更换，文件名、题量和题目应在下次打开时一起更新。
  const [preview, setPreview] = useState<{ fileName: string; info: CatalogInfo } | null>(null);
  const info = preview?.info ?? current;
  const isPdf = info.format === "PDF";
  const independent = independentDescription(info.independentCount, info.questionCount);
  const location = independent ? "练习分组" : `教材${isPdf ? "页码" : "小节"}`;
  return (
    <Dialog
      open={preview !== null}
      onOpenChange={(open) => setPreview(open ? { fileName, info: current } : null)}
    >
      <DialogTrigger asChild>{children}</DialogTrigger>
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
            {preview?.fileName ?? fileName} · 共 {info.questionCount} 题
            {independent ? <span className="block">{independent.description}</span> : null}
          </DialogDescription>
          {preview ? <PreviewQuestions id={materialId} isPdf={isPdf} location={location} /> : null}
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
  const [source, setSource] = useState(() => {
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
    <MaterialLoader load={source.preview} onLoaded={({ quiz }) => setSource(quiz)} />
  );
}
