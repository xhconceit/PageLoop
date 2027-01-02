import { useDeferredValue } from "react";
import { ErrorBoundary } from "../components/error-boundary";
import { ErrorPage } from "../components/error-page";
import { useStudyStore } from "../data/state/study-store";
import { selectCatalog } from "../features/library/catalog/catalog-entries";
import { LibraryEmpty } from "../features/library/library-empty";
import MaterialCatalog from "../features/library/material-catalog";
import { useLibraryControls } from "../features/library/use-library-controls";

export function LibraryPage() {
  return (
    <ErrorBoundary
      fallback={({ retry, retryRef }) => (
        <ErrorPage
          title="暂时无法显示资料库"
          onRetry={retry}
          retryRef={retryRef}
          className="min-h-full"
        />
      )}
    >
      <LibraryContent />
    </ErrorBoundary>
  );
}

function LibraryContent() {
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
