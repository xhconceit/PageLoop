import { Button } from "@pageloop/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@pageloop/ui/components/dialog";
import { type ImportedQuiz, independentSummary } from "../import/prepare-import";
import type { LibraryMaterial } from "../reader/reader-store";
import { replacementCounts } from "./quiz-replacement";

type Props = {
  material: LibraryMaterial;
  nextQuiz: ImportedQuiz;
  completed: number;
  onCancel: () => void;
  onConfirm: () => void;
  restoreFocus: () => void;
};

export function QuizReplacementDialog({
  material,
  nextQuiz,
  completed,
  onCancel,
  onConfirm,
  restoreFocus,
}: Props) {
  const { drafts, assessed } = replacementCounts(material);
  const independent = independentSummary(nextQuiz.questions);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onCancel();
        }
      }}
    >
      <DialogContent
        size="sm"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          restoreFocus();
        }}
      >
        <DialogHeader>
          <DialogTitle>确认更换题库？</DialogTitle>
          <DialogDescription>
            更换后会清空这本教材的作答历史、草稿、自评和错题，无法撤销。阅读进度和笔记会保留。
          </DialogDescription>
        </DialogHeader>
        <dl className="bg-practice-surface grid gap-2 rounded-md p-3 text-xs">
          <div className="flex gap-3">
            <dt className="text-muted-foreground shrink-0">原题库</dt>
            <dd>{material.quiz?.fileName}</dd>
          </div>
          <div className="flex gap-3">
            <dt className="text-muted-foreground shrink-0">新题库</dt>
            <dd>
              {nextQuiz.fileName}
              {independent ? <span className="block">{independent.description}</span> : null}
            </dd>
          </div>
        </dl>
        <p className="text-danger-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold tabular-nums">
          <span>已作答 {completed} 题</span>
          <span>草稿 {drafts} 题</span>
          <span>自评 {assessed} 题</span>
        </p>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="secondary">
              取消
            </Button>
          </DialogClose>
          <Button type="button" variant="danger" onClick={onConfirm}>
            确认更换
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
