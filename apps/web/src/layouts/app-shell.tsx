import { type RefObject, useRef, useState } from "react";
import { Outlet, useMatch } from "react-router";
import type { CatalogSnapshot } from "../features/library/use-catalog-view";
import { useReaderStore } from "../features/reader/reader-store";
import { TitleBar } from "./title-bar";

export type AppShellContext = {
  setImportDialogOpen: (open: boolean) => void;
  catalog: RefObject<CatalogSnapshot | null>;
};

export function AppShell() {
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const catalog = useRef<CatalogSnapshot | null>(null);
  const materialName = useReaderStore((state) => state.materials[0]?.materialName);
  const isReader = useMatch("/reader") !== null && materialName !== undefined;
  const libraryTitle = importDialogOpen ? "PageLoop · 导入学习资料" : "PageLoop · 资料库";
  const title = isReader ? materialName : libraryTitle;

  return (
    <div className="bg-background text-foreground flex h-dvh flex-col overflow-hidden font-sans antialiased">
      <TitleBar title={title} showBack={isReader} />
      <div className="min-h-0 flex-1 overflow-auto">
        <Outlet context={{ setImportDialogOpen, catalog } satisfies AppShellContext} />
      </div>
    </div>
  );
}
