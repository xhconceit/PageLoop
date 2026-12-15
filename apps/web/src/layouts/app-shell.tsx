import { useState } from "react";
import { Outlet, useMatch } from "react-router";
import type { CatalogSnapshot } from "../features/library/use-catalog-view";
import { useReaderStore } from "../features/reader/reader-store";
import { StorageNotice } from "./storage-status";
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
  const materialName = useReaderStore((state) => state.materials[0]?.materialName);
  const isReader = useMatch("/reader") !== null && materialName !== undefined;
  const libraryTitle = importDialogOpen ? "PageLoop · 导入学习资料" : "PageLoop · 资料库";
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
