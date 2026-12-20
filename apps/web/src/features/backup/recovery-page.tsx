import type {
  RecoveryPoint,
  RecoveryReceipt,
  RecoveryStatus,
  RecoveryTarget,
} from "@pageloop/storage";
import { Banner } from "@pageloop/ui/components/banner";
import { Button } from "@pageloop/ui/components/button";
import { Checkbox } from "@pageloop/ui/components/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@pageloop/ui/components/dialog";
import { useLayoutEffect, useRef, useState } from "react";
import type { Recovery, RecoveryTask } from "../../persistence/backup/recovery";
import { SnapshotDetails } from "./snapshot-details";

type SessionProps = { session: Recovery };

export function RecoveryPage({ session }: SessionProps) {
  const state = session.useRecoveryState((store) => store.state);
  return (
    <div className="bg-background text-foreground min-h-dvh font-sans antialiased">
      <header
        data-tauri-drag-region="true"
        className="h-title-bar border-control-border text-muted-foreground flex items-center justify-center border-b text-xs font-semibold select-none"
      >
        PageLoop · 恢复维护
      </header>
      <main className="mx-auto flex max-w-2xl flex-col gap-5 px-5 py-6 text-sm leading-relaxed sm:py-12">
        <h1 className="text-xl font-semibold">恢复资料库</h1>
        {state.phase === "loading" && <p role="status">正在检查当前资料库和切换记录…</p>}
        {state.phase === "failed" && (
          <>
            <Banner variant="error">暂时无法确认当前资料库。{state.message}</Banner>
            <Button type="button" className="self-start" onClick={() => void session.refresh()}>
              重新检查
            </Button>
          </>
        )}
        {state.phase === "ready" && (
          <RecoveryWorkspace session={session} status={state.status} task={state.task} />
        )}
      </main>
    </div>
  );
}

function PointDetails({ point }: { point: RecoveryPoint }) {
  return (
    <div className="min-w-0 space-y-1 tabular-nums">
      <p>
        版本 {point.revision} · {point.materialCount} 份资料 · 下一编号 {point.nextMaterialId}
      </p>
      <p className="text-muted-foreground text-xs wrap-anywhere">库代号 {point.generation}</p>
    </div>
  );
}

function CurrentLibrary({ active }: { active: RecoveryTarget }) {
  switch (active.kind) {
    case "normal":
      return <PointDetails point={active} />;
    case "missing":
      return <p>尚未创建资料库。请从可信的备份恢复。</p>;
    case "damaged":
      return (
        <Banner variant="error">
          当前库无法完整读取，版本、资料数和下一编号未知。将保留故障目录，仅在独立目录建立新库。
        </Banner>
      );
  }
}

function ReceiptNotice({ receipt }: { receipt: RecoveryReceipt }) {
  return (
    <p role="status">
      {receipt.kind === "rollback" ? "回退" : "恢复"}切换已提交。请重新启动 PageLoop
      验证全部学习记录。
    </p>
  );
}

function RecoveryWorkspace({
  session,
  status,
  task,
}: SessionProps & { status: RecoveryStatus; task: RecoveryTask }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  if (task.phase === "leaving") {
    return <p role="status">正在重新启动，请等待资料库完整打开…</p>;
  }
  if (task.phase === "committed") {
    return (
      <>
        <ReceiptNotice receipt={task.receipt} />
        {task.error ? <Banner variant="error">{task.error}</Banner> : null}
        <Button type="button" className="self-start" onClick={() => void session.leave()}>
          重新启动并验证
        </Button>
      </>
    );
  }

  function select(button: HTMLButtonElement, generation?: string) {
    trigger.current = button;
    void session.choose(generation);
  }

  return (
    <>
      <section className="space-y-2">
        <h2 className="font-semibold">当前资料库</h2>
        <CurrentLibrary active={status.active} />
        <p className="text-muted-foreground text-xs tabular-nums">
          可用空间 {status.availableBytes.toLocaleString("zh-CN")} 字节
        </p>
        {status.interrupted ? (
          <p role="status">上次切换未完成，原状态已保留。请重新预检。</p>
        ) : null}
        {status.receipt ? <ReceiptNotice receipt={status.receipt} /> : null}
        {task.phase === "idle" && task.error && <Banner variant="error">{task.error}</Banner>}
      </section>
      <section className="border-control-border space-y-3 border-t pt-4">
        <h2 className="font-semibold">从 ZIP 备份恢复</h2>
        <p className="text-muted-foreground text-xs">
          请仅使用来源可信的备份。预检会在本机建立明文副本，中断后可能保留。确认切换前不会更改当前资料库。
        </p>
        <Button ref={first} type="button" onClick={(event) => select(event.currentTarget)}>
          选择备份并预检
        </Button>
      </section>
      <section className="border-control-border space-y-3 border-t pt-4">
        <h2 className="font-semibold">回退到保留的旧库</h2>
        <p className="text-muted-foreground text-xs">
          只列出可以预检的旧库，最近保留的排在前面。回退前会复制并试读，当前库也会保留。
        </p>
        {status.previous.length === 0 ? (
          <p>暂无可预检的旧库。</p>
        ) : (
          <ul className="space-y-2">
            {status.previous.map((previous) => (
              <li
                key={previous.generation}
                className="bg-practice-surface flex flex-wrap items-center justify-between gap-2 rounded-md p-3"
              >
                <PointDetails point={previous} />
                <Button
                  type="button"
                  variant="secondary"
                  aria-label={`预检旧库 ${previous.generation}`}
                  onClick={(event) => select(event.currentTarget, previous.generation)}
                >
                  预检旧库
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <footer className="border-control-border flex flex-wrap items-center justify-end gap-2 border-t pt-4">
        <Button type="button" variant="secondary" onClick={() => void session.refresh()}>
          重新检查
        </Button>
        {status.active.kind === "normal" && (
          <Button type="button" variant="secondary" onClick={() => void session.leave()}>
            重新打开当前库
          </Button>
        )}
      </footer>
      <Dialog
        open={task.phase !== "idle"}
        onOpenChange={(open) => {
          if (!open) {
            void session.cancel();
          }
        }}
      >
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (document.activeElement === document.body) {
              const button = trigger.current?.isConnected ? trigger.current : first.current;
              button?.focus();
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>{task.phase === "review" ? "确认整库替换" : "核对资料库"}</DialogTitle>
            <DialogDescription>请在本次操作结束后再关闭或刷新窗口。</DialogDescription>
          </DialogHeader>
          <RecoveryProgress session={session} task={task} />
        </DialogContent>
      </Dialog>
    </>
  );
}

const progress = {
  choosing: "请选择可信的 PageLoop 备份，或等待旧库副本就绪…",
  preparing: "正在校验来源并建立独立资料库…",
  validating: "正在逐本试读教材、题库和学习记录…",
  sealing: "正在复核来源、独立资料库和当前版本…",
  cancelling: "正在结束预检…",
};

function RecoveryProgress({ session, task }: SessionProps & { task: RecoveryTask }) {
  switch (task.phase) {
    case "choosing":
    case "preparing":
    case "validating":
    case "sealing":
    case "cancelling":
    case "release-error":
      return (
        <>
          {task.phase === "release-error" ? (
            <Banner variant="error">无法确认本次预检已结束。请重试关闭后再进行其他操作。</Banner>
          ) : (
            <p role="status">{progress[task.phase]}</p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              aria-disabled={task.phase === "cancelling"}
              onClick={() => void session.cancel()}
            >
              {task.phase === "release-error" ? "重试关闭" : "取消"}
            </Button>
          </DialogFooter>
        </>
      );
    case "review":
      return <Review key={task.operationId} task={task} session={session} />;
    case "committing":
      return <p role="status">正在复核并提交整库切换，请勿退出…</p>;
    case "pending":
    case "querying":
      return (
        <>
          <Banner variant="error">当前使用的资料库待确认。{task.message} 请保留所有目录。</Banner>
          <DialogFooter>
            <Button
              type="button"
              aria-disabled={task.phase === "querying"}
              onClick={() => void session.query()}
            >
              {task.phase === "querying" ? "正在核对…" : "核对切换结果"}
            </Button>
          </DialogFooter>
        </>
      );
    case "idle":
    case "committed":
    case "leaving":
      return null;
  }
}

function Review({
  session,
  task,
}: SessionProps & { task: Extract<RecoveryTask, { phase: "review" }> }) {
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const dismiss = useRef<HTMLButtonElement>(null);
  // 预检结束会替换整个按钮区。必须在下一次按键前把焦点交给取消按钮。
  useLayoutEffect(() => {
    dismiss.current?.focus();
  }, []);
  const { preview, operationId } = task;
  const rollback = preview.kind === "rollback";
  const empty = preview.materialCount === 0;

  return (
    <>
      <section className="space-y-1">
        <h3 className="font-semibold">{rollback ? "选定的旧库" : "选定的备份"}</h3>
        <SnapshotDetails summary={preview} />
        <p className="text-muted-foreground text-xs wrap-anywhere">
          来源代号 {preview.sourceGeneration}
        </p>
      </section>
      <section className="space-y-1">
        <h3 className="font-semibold">当前资料库</h3>
        <CurrentLibrary active={preview.target} />
        <p className="tabular-nums">
          新库版本 {preview.revision}，下一编号 {preview.nextMaterialId}。可用空间{" "}
          {preview.availableBytes.toLocaleString("zh-CN")} 字节。
        </p>
      </section>
      {preview.target.kind === "missing" ? (
        <p>确认后将使用这份完整快照创建资料库。当前没有可用于回退的旧库。</p>
      ) : (
        <p>
          本次将整库替换，不合并学习记录。当前库会原样保留，其中较新的草稿、笔记和答题记录不会带入新库。
        </p>
      )}
      {empty && (
        <label className="text-danger-foreground flex items-start gap-2">
          <Checkbox
            checked={confirmEmpty}
            onChange={(event) => setConfirmEmpty(event.currentTarget.checked)}
          />
          我确认将切换到空库，打开后看不到任何资料和学习记录。
        </label>
      )}
      <DialogFooter>
        <Button
          ref={dismiss}
          type="button"
          variant="secondary"
          onClick={() => void session.cancel()}
        >
          取消
        </Button>
        <Button
          type="button"
          variant="danger"
          disabled={empty && !confirmEmpty}
          onClick={() => void session.commit(operationId, confirmEmpty)}
        >
          {rollback ? "确认整库回退" : "确认整库恢复"}
        </Button>
      </DialogFooter>
    </>
  );
}
