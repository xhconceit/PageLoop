import { useStorageState } from "../../data/persistence/persistence";
import { useStudyStore } from "../../data/state/study-store";

export function SaveIndicator() {
  const phase = useStorageState((state) => state.status.phase);
  const drafts = useStudyStore((state) => Object.keys(state.noteDrafts).length > 0);
  if (drafts && phase !== "saving") {
    return (
      <span className="text-brand-accent text-xxs shrink-0 max-sm:sr-only" role="status">
        笔记草稿未保存
      </span>
    );
  }
  if (phase !== "saving" && phase !== "saved") {
    return null;
  }
  return (
    <span
      className="text-muted-foreground text-xxs shrink-0 font-normal max-sm:sr-only"
      role="status"
    >
      {phase === "saving" ? "正在保存…" : "已自动保存"}
    </span>
  );
}
