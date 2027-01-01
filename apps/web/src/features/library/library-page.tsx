import { useDeferredValue } from "react";
import { useStudyStore } from "../../state/study-store";
import { selectCatalog } from "./catalog-entries";
import { LibraryEmpty } from "./library-empty";
import MaterialCatalog from "./material-catalog";
import { useLibraryControls } from "./use-library-controls";

export function LibraryPage() {
  const controls = useLibraryControls();
  const entries = useStudyStore(selectCatalog);
  // 首次导入会同步写入资料并跳到阅读页。让路由先切换，避免短暂渲染即将离开的列表。
  const showCatalog = useDeferredValue(entries.length > 0);

  return (
    <main className="@container flex h-full flex-col">
      {showCatalog && entries.length ? (
        <MaterialCatalog entries={entries} controls={controls} />
      ) : (
        <>
          <div className="md-plus:px-10 mx-auto w-full max-w-285 px-4">
            <h1 className="border-control-border font-display border-b pt-5.5 pb-4 text-3xl">
              资料库
            </h1>
          </div>
          <LibraryEmpty importButton={controls.importButton} />
        </>
      )}
    </main>
  );
}
