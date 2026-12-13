import { useState } from "react";
import { Outlet } from "react-router";
import { TitleBar } from "./title-bar";

export function AppShell() {
  const [importing, setImporting] = useState(false);
  return (
    <div className="bg-background text-foreground flex h-dvh flex-col overflow-hidden font-sans antialiased">
      <TitleBar importing={importing} />
      <div className="min-h-0 flex-1 overflow-auto">
        <Outlet context={setImporting} />
      </div>
    </div>
  );
}
