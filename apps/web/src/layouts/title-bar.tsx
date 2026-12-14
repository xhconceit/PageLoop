import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { Link, useMatch } from "react-router";
import { useReaderStore } from "../features/reader/reader-store";
import { useTheme } from "../hooks/use-theme";

export function TitleBar({ importing }: { importing: boolean }) {
  const { dark, toggleTheme } = useTheme();

  const materialName = useReaderStore((state) => state.materials[0]?.materialName);

  const isReader = useMatch("/reader") !== null && materialName !== undefined;

  const isMacOS =
    "isTauri" in window && window.isTauri === true && navigator.userAgent.includes("Macintosh");

  // 左右操作区等宽，让长标题截断后仍在窗口正中。
  const actionsWidth = "w-16 shrink-0 group-data-macos:w-26 sm:w-28 sm:group-data-macos:w-38";
  const libraryTitle = importing ? "PageLoop · 导入学习资料" : "PageLoop · 资料库";
  const title = isReader ? materialName : libraryTitle;

  const nextTheme = dark ? "浅色" : "深色";

  return (
    <header
      data-macos={isMacOS || undefined}
      data-tauri-drag-region={isMacOS ? "deep" : undefined}
      className="bg-background border-control-border from-background to-practice-surface group flex h-11 shrink-0 items-center justify-between gap-2 border-b bg-linear-to-b px-2 select-none sm:gap-3 sm:px-3"
    >
      {/* 左侧导航，给 macOS 原生按钮预留空间 */}
      <div className={`${actionsWidth} group-data-macos:pl-18`}>
        {isReader ? (
          <Button
            variant="tool"
            size="xs"
            className="border-transparent bg-transparent px-1.5 font-normal"
            asChild
          >
            <Link to="/" aria-label="返回资料库首页" title="返回资料库">
              <Icon name="chevron-left" />
              <span className="hidden sm:inline">资料库</span>
            </Link>
          </Button>
        ) : isMacOS ? (
          <span className="text-muted-foreground text-xxs hidden items-center gap-1 px-1.5 font-normal sm:inline-flex">
            <Icon name="panel-left" />
            资料库
          </span>
        ) : null}
      </div>

      {/* 中间窗口标题 */}
      <div
        className="text-muted-foreground max-w-135 truncate text-xs font-semibold max-2xl:group-data-macos:max-w-9/25"
        title={title}
      >
        {title}
      </div>

      {/* 右侧主题和帮助 */}
      <div className={`${actionsWidth} flex items-center justify-end gap-2`}>
        <Button
          type="button"
          variant="secondary"
          size="xs"
          shape="pill"
          aria-label={isMacOS ? `切换到${nextTheme}模式` : "深色模式"}
          title={`切换到${nextTheme}模式`}
          aria-pressed={isMacOS ? undefined : dark}
          onClick={toggleTheme}
          className="text-muted-foreground hover:text-brand-accent hover:border-brand-accent gap-1.25 font-medium max-sm:size-7 max-sm:px-0 sm:h-6.5 sm:px-2.25"
        >
          <Icon name={dark ? "sun" : "moon"} size="sm" />
          <span className="hidden sm:inline">{isMacOS ? nextTheme : "深色模式"}</span>
        </Button>
      </div>

      {/* 弹窗打开时隔离外部点击并保留输入焦点，mousedown 仍需冒泡给 Tauri。 */}
      <div
        aria-hidden="true"
        className="pointer-events-auto fixed inset-x-0 top-0 z-100 hidden h-11 group-data-macos:in-[body:has([data-slot=dialog-overlay])]:block"
        data-tauri-drag-region="true"
        onMouseDown={(event) => event.preventDefault()}
        onPointerDown={(event) => event.stopPropagation()}
      />
    </header>
  );
}
