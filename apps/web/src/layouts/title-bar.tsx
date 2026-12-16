import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { cn } from "@pageloop/ui/lib/utils";
import { useRef } from "react";
import { Link } from "react-router";
import { BackupProgress, BackupTrigger } from "../features/backup/backup-controls";
import { RestoreDialog } from "../features/backup/restore-dialog";
import { persistence } from "../features/reader/persistence";
import { useEnvironment } from "../hooks/use-environment";
import { useTheme } from "../hooks/use-theme";
import { SaveIndicator } from "./storage-status";

type TitleBarProps = {
  title: string;
  showBack: boolean;
};

export function TitleBar({ title, showBack }: TitleBarProps) {
  const { isMacOSDesktop } = useEnvironment();
  const { dark, toggleTheme } = useTheme();
  const backupTrigger = useRef<HTMLButtonElement>(null);

  // 两侧等宽以保持标题居中，macOS 桌面端还要为原生窗口按钮留出空间。
  const actionsWidth = cn(
    isMacOSDesktop ? "w-26" : "w-8",
    persistence.backup ? "max-sm:w-35 sm:w-58 md:w-72" : "sm:w-24",
  );

  return (
    <>
      <header
        data-macos={isMacOSDesktop || undefined}
        data-tauri-drag-region={isMacOSDesktop ? "deep" : undefined}
        className={cn(
          "h-title-bar flex shrink-0 items-center justify-between gap-2 px-2 select-none sm:gap-3 sm:px-3",
          "bg-background border-control-border from-background to-practice-surface border-b bg-linear-to-b",
        )}
      >
        <div className={cn(actionsWidth, "shrink-0", isMacOSDesktop && "pl-18")}>
          {showBack ? (
            <Button
              variant="tool"
              size="xs"
              className="hover:text-foreground border-transparent bg-transparent px-1.5 text-xs font-medium"
              asChild
            >
              <Link to="/" aria-label="返回资料库首页" title="返回资料库">
                <Icon name="chevron-left" />
                <span className="hidden sm:inline">资料库</span>
              </Link>
            </Button>
          ) : null}
          {!showBack && isMacOSDesktop ? (
            <span className="text-muted-foreground text-xxs hidden items-center gap-1 px-1.5 font-normal sm:inline-flex">
              <Icon name="panel-left" />
              资料库
            </span>
          ) : null}
        </div>

        <div
          className="text-muted-foreground max-w-135 truncate text-xs font-semibold"
          title={title}
        >
          {title}
        </div>

        <div className={cn(actionsWidth, "flex shrink-0 items-center justify-end gap-2")}>
          <SaveIndicator />
          <BackupTrigger ref={backupTrigger} />
          <RestoreDialog />
          <Button
            type="button"
            variant="secondary"
            size="xs"
            shape="pill"
            title={dark ? "切换到浅色模式" : "切换到深色模式"}
            aria-pressed={dark}
            onClick={toggleTheme}
            className={cn(
              "text-muted-foreground font-medium",
              persistence.backup ? "max-md:size-7 max-md:px-0" : "max-sm:size-7 max-sm:px-0",
              "hover:text-brand-accent hover:border-brand-accent",
              "aria-pressed:bg-accent-soft aria-pressed:text-brand-accent",
            )}
          >
            <Icon name="moon" size="sm" />
            <span className={persistence.backup ? "max-md:sr-only" : "max-sm:sr-only"}>
              深色模式
            </span>
          </Button>
        </div>

        {/* 弹窗打开时隔离外部点击并保留输入焦点，mousedown 仍需冒泡给 Tauri。 */}
        {isMacOSDesktop ? (
          <div
            aria-hidden="true"
            className="h-title-bar pointer-events-auto fixed inset-x-0 top-0 z-100 hidden in-[body:has([data-slot=dialog-overlay])]:block"
            data-tauri-drag-region="true"
            onMouseDown={(event) => event.preventDefault()}
            onPointerDown={(event) => event.stopPropagation()}
          />
        ) : null}
      </header>
      <BackupProgress returnFocus={() => backupTrigger.current?.focus()} />
    </>
  );
}
