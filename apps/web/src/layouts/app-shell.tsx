import { Outlet } from "react-router";
import { TitleBar } from "./title-bar";

export function AppShell() {
  return (
    <div className="bg-background text-foreground flex h-dvh flex-col overflow-hidden font-sans antialiased">
      <TitleBar />
      <div className="min-h-0 flex-1 overflow-auto">
        <Outlet />
      </div>
    </div>
  );
}
