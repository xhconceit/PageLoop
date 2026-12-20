import { Banner } from "@pageloop/ui/components/banner";
import { Button } from "@pageloop/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@pageloop/ui/components/dialog";
import { cn } from "@pageloop/ui/lib/utils";
import type { Ref } from "react";
import { materialLabels } from "../../materials/material-label";
import {
  type BackupState,
  backupBlocksEditing,
  backupBlocksLeave,
} from "../../persistence/backup/backup-export";
import { persistence, useStorageState } from "../../persistence/persistence";
import { useStudyStore } from "../../state/study-store";
import { BackupDialogContent } from "./backup-dialog-content";
import { SnapshotDetails } from "./snapshot-details";

export function BackupTrigger({ ref }: { ref: Ref<HTMLButtonElement> }) {
  const state = useStorageState((session) => session.backup);
  const importing = useStorageState((session) => session.quizImports > 0);
  const checking = useStorageState((session) => session.preflight.phase !== "idle");
  const backup = persistence.backup;
  if (!backup) {
    return null;
  }
  const enabled = state.phase === "idle" && !importing && !checking;
  return (
    <Dialog
      open={backupBlocksEditing(state)}
      onOpenChange={(open) => {
        if (open) {
          backup.open();
        } else if (backupBlocksEditing(state)) {
          void backup.cancel();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          ref={ref}
          type="button"
          variant="tool"
          size="xs"
          shape="pill"
          aria-disabled={!enabled}
          aria-label="备份资料库"
          title={importing ? "题库读取结束后可备份" : "备份资料库"}
        >
          备份
        </Button>
      </DialogTrigger>
      <BackupDialogContent>
        <DialogHeader>
          <DialogTitle>备份资料库</DialogTitle>
          <DialogDescription>
            备份包含教材、题库、答案、草稿、笔记和标注。ZIP
            文件未加密，请妥善保管，并在其他存储设备上另存一份。校验时会在本机暂存明文副本，异常中断后可能保留。
          </DialogDescription>
        </DialogHeader>
        <BackupSelection
          enabled={state.phase === "confirm"}
          onChoose={() => void backup.prepare()}
        />
        {state.phase === "preparing" && (
          <p role="status" className="text-muted-foreground text-xs">
            正在保存并生成快照，完成后可以继续编辑。请暂勿关闭或刷新窗口。
          </p>
        )}
      </BackupDialogContent>
    </Dialog>
  );
}

// 只在打开备份确认框时检查整库，不让标题栏订阅每次答题输入。
function BackupSelection({ enabled, onChoose }: { enabled: boolean; onChoose: () => void }) {
  const materials = useStudyStore((state) => state.materials);
  const affected = materials.filter((material) => material.quiz?.sourceIssue);
  const label = materialLabels(materials);
  return (
    <>
      {affected.length ? (
        <Banner variant="error">
          请先在资料库中选择下列资料，按「当前教材配套文件」的提示修正题库后再备份。
          <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto">
            {affected.map((item) => (
              <li key={item.id}>
                {label(item)} · {item.quiz?.fileName}
              </li>
            ))}
          </ul>
        </Banner>
      ) : (
        <p className="text-sm leading-relaxed">
          选择文件夹后会先保存本窗口的学习记录，再生成快照供你核对。未确认的笔记、其他窗口未保存的输入和快照之后的修改不会写进这份备份。
        </p>
      )}
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="secondary">
            取消
          </Button>
        </DialogClose>
        <Button type="button" aria-disabled={!enabled || affected.length > 0} onClick={onChoose}>
          选择文件夹
        </Button>
      </DialogFooter>
    </>
  );
}

function notice(state: BackupState) {
  switch (state.phase) {
    case "idle":
    case "confirm":
    case "choosing":
    case "preparing":
      return null;
    case "validating":
      return "正在试读备份中的教材、题库和学习记录。现在可以继续编辑。";
    case "review":
      return "备份校验通过。请核对快照，生成快照后的修改不在本次备份中。";
    case "publishing":
      return "正在写入并核对备份文件…";
    case "pending":
      return "尚未确认备份结果。请核对本次导出，不要移动或修改目标文件。";
    case "cancelling":
      return "正在结束备份任务…";
    case "complete":
      return "备份已导出到所选文件夹。";
    case "recovered":
      return "已核实上次备份。本次没有新建备份。";
    case "failed":
    case "uncertain":
      return state.message;
  }
}

// 试读完成后原位预览。即使用户已经开始新的编辑也不弹窗或抢走输入焦点。
export function BackupProgress({ returnFocus }: { returnFocus: () => void }) {
  const state = useStorageState((session) => session.backup);
  const backup = persistence.backup;
  const message = notice(state);
  if (!backup || !message) {
    return null;
  }

  const error =
    state.phase === "failed" || state.phase === "uncertain" || state.phase === "pending";
  const finished = state.phase === "complete" || state.phase === "recovered";
  return (
    <section
      aria-label="资料库备份"
      className={cn(
        "mx-4 mt-2 flex max-h-1/2 shrink-0 flex-wrap items-center justify-between gap-2 overflow-y-auto rounded-md border px-3 py-2 text-xs",
        "border-control-border bg-practice-surface",
      )}
    >
      <div className="min-w-0 space-y-0.5" role={error ? "alert" : "status"}>
        <p className={cn("font-medium", error && "text-error", finished && "text-success")}>
          {message}
        </p>
        {"summary" in state ? <SnapshotDetails summary={state.summary} /> : null}
        {finished && !state.acknowledged && (
          <p>备份文件已生成，但未能记录回执。下次选择此文件夹时可能需要再次核对。</p>
        )}
        {backupBlocksLeave(state) && (
          <p className="text-muted-foreground">请在备份任务结束后关闭或刷新窗口。</p>
        )}
      </div>
      <BackupActions state={state} returnFocus={returnFocus} />
    </section>
  );
}

function BackupActions({ state, returnFocus }: { state: BackupState; returnFocus: () => void }) {
  function dismiss() {
    returnFocus();
    void persistence.backup?.cancel();
  }

  return (
    <div className="ml-auto flex items-center gap-2">
      {(state.phase === "validating" || state.phase === "review") && (
        <Button type="button" variant="secondary" size="sm" onClick={dismiss}>
          取消备份
        </Button>
      )}
      {(state.phase === "review" || state.phase === "pending" || state.phase === "publishing") && (
        <Button
          type="button"
          size="sm"
          aria-disabled={state.phase === "publishing"}
          onClick={() => void persistence.backup?.publish()}
        >
          {state.phase === "pending" ? "核对结果" : "确认导出"}
        </Button>
      )}
      {(state.phase === "failed" || state.phase === "complete" || state.phase === "recovered") && (
        <Button type="button" variant="secondary" size="sm" onClick={dismiss}>
          关闭提示
        </Button>
      )}
    </div>
  );
}
