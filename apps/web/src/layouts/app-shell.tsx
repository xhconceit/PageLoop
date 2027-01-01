import { useState } from "react";
import { Outlet, useMatch } from "react-router";
import type { CatalogSnapshot } from "../materials/catalog-view";
import { readerPattern } from "../router/paths";
import { useStudyStore } from "../state/study-store";
import { StorageNotice } from "./storage/storage-notice";
import { TitleBar } from "./title-bar";

export type AppShellContext = {
  importDialogOpen: boolean;
  setImportDialogOpen: (open: boolean) => void;
  catalog: CatalogSnapshot | null;
  saveCatalog: (view: CatalogSnapshot) => void;
};

export function AppShell() {
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [catalog, saveCatalog] = useState<CatalogSnapshot | null>(null);
  const requested = useMatch(readerPattern)?.params.materialId;
  const materialName = useStudyStore((state) =>
    requested === undefined
      ? undefined
      : state.materials.find((item) => String(item.id) === requested)?.materialName,
  );
  const isReader = materialName !== undefined;
  const libraryTitle = importDialogOpen ? "循页 · 导入学习资料" : "循页 · 资料库";
  const title = isReader ? materialName : libraryTitle;

  return (
    <div className="bg-background text-foreground flex h-dvh flex-col overflow-hidden font-sans antialiased">
      <TitleBar title={title} showBack={isReader} />
      <StorageNotice />
      <div className="min-h-0 flex-1 overflow-auto">
        <Outlet
          context={
            {
              importDialogOpen,
              setImportDialogOpen,
              catalog,
              saveCatalog,
            } satisfies AppShellContext
          }
        />
      </div>
    </div>
  );
}
