import { useDeferredValue } from "react";
import { usePageModule } from "../../hooks/use-page-module";
import type { LibraryMaterial } from "../../state/material";
import { useStudyStore } from "../../state/study-store";
import { LibraryEmpty } from "./library-empty";
import { type LibraryControls, useLibraryControls } from "./use-library-controls";

const loadCatalog = () => import("./material-catalog");

function Catalog({
  materials,
  controls,
}: {
  materials: LibraryMaterial[];
  controls: LibraryControls;
}) {
  const MaterialCatalog = usePageModule(loadCatalog)?.default;
  return MaterialCatalog ? (
    <MaterialCatalog materials={materials} controls={controls} />
  ) : (
    <p role="status" className="md-plus:px-10 mx-auto w-full max-w-285 px-4 py-5 text-sm">
      正在加载资料库…
    </p>
  );
}

export function LibraryPage() {
  const controls = useLibraryControls();
  const materials = useStudyStore((state) => state.materials);
  // 首次导入会同步写入资料并跳到阅读页。让路由先切换，避免短暂渲染即将离开的列表。
  const showCatalog = useDeferredValue(materials.length > 0);

  return (
    <main className="@container flex h-full flex-col">
      {showCatalog && materials.length ? (
        <Catalog materials={materials} controls={controls} />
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
