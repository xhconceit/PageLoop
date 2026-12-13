import { type RefObject, useRef, useState } from "react";
import { Outlet } from "react-router";
import type { CatalogSnapshot } from "../features/library/use-catalog-view";
import { TitleBar } from "./title-bar";

export type AppShellContext = {
  setImporting: (open: boolean) => void;
  catalog: RefObject<CatalogSnapshot | null>;
};

export function AppShell() {
  const [importing, setImporting] = useState(false);
  const catalog = useRef<CatalogSnapshot | null>(null);
  return (
    <div className="bg-background text-foreground flex h-dvh flex-col overflow-hidden font-sans antialiased">
      <TitleBar importing={importing} />
      <div className="min-h-0 flex-1 overflow-auto">
        <Outlet context={{ setImporting, catalog } satisfies AppShellContext} />
      </div>
    </div>
  );
}
