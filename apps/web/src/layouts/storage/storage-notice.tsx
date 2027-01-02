import { Banner } from "@pageloop/ui/components/banner";
import { Button } from "@pageloop/ui/components/button";
import { persistence, useStorageState } from "../../data/persistence/persistence";

export function StorageNotice() {
  const status = useStorageState((state) => state.status);
  const reloadError = useStorageState((state) => state.reloadError);
  if (reloadError) {
    return (
      <Banner variant="error" className="mx-4 mt-2 shrink-0">
        页面刷新失败。{reloadError}
        <Button type="button" variant="link" size="sm" onClick={persistence.requestReload}>
          重试刷新
        </Button>
      </Banner>
    );
  }
  if (status.phase !== "save-error" && status.phase !== "conflict") {
    return null;
  }
  return (
    <Banner variant="error" className="mx-4 mt-2 shrink-0">
      学习记录尚未保存。{status.message}
      {status.phase === "save-error" && (
        <Button type="button" variant="link" size="sm" onClick={persistence.retry}>
          重试保存
        </Button>
      )}
    </Banner>
  );
}
