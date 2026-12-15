import type { BackupSummary, RecoveryReview, RestorePreview } from "@pageloop/storage";

export function SnapshotDetails({
  summary,
}: {
  summary: BackupSummary | RestorePreview | RecoveryReview;
}) {
  const date = new Date(summary.createdAt);
  return (
    <div className="text-muted-foreground space-y-0.5 tabular-nums">
      <p>
        快照时间 <time dateTime={summary.createdAt}>{date.toLocaleString("zh-CN")}</time>
        {" · "}来源版本 {summary.sourceRevision} · {summary.materialCount} 份资料 ·{" "}
        {summary.objectCount} 个独立文件 · 数据共 {summary.totalBytes.toLocaleString("zh-CN")} 字节
      </p>
      {"fileName" in summary ? <p className="wrap-anywhere">{summary.fileName}</p> : null}
    </div>
  );
}
