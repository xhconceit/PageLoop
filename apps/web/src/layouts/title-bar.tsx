import { Button } from "@pageloop/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@pageloop/ui/components/dialog";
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

        <UsageGuide reading={isReader} />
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

function UsageGuide({ reading }: { reading: boolean }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="tool" size="xs" shape="circle" aria-label="使用帮助">
          ?
        </Button>
      </DialogTrigger>
      <DialogContent size="sm" className="gap-3.5 overflow-hidden p-4 sm:p-6">
        <DialogHeader className="shrink-0">
          <div className="flex items-center justify-between">
            <DialogTitle>使用帮助</DialogTitle>
            <DialogClose asChild>
              <Button
                type="button"
                variant="tool"
                shape="circle"
                size="sm"
                aria-label="关闭"
                className="hover:bg-practice-surface border-0 bg-transparent"
              >
                <Icon name="x" />
              </Button>
            </DialogClose>
          </div>
          <DialogDescription>
            {reading ? "阅读、练习与笔记" : "导入与打开学习资料"}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain text-sm leading-relaxed font-normal">
          {reading ? (
            <>
              <p>
                点击「目录」切换小节或页码。选中文字可高亮、加下划线或写摘录笔记，页脚的「记笔记」可记录整节或整页的想法。
              </p>
              <p className="md-plus:block hidden">
                点击右侧的「练习」或「笔记」切换面板，使用分隔线上的箭头收起一栏或恢复双栏。
              </p>
              <p className="md-plus:hidden">
                点击底部的「练习」或「笔记」打开面板，关闭面板后可继续阅读。
              </p>
              <p>
                答错后点击「回看原文」，从教材页脚返回原题重答。在「错题回看」中可对照之前的作答和参考答案。
              </p>
            </>
          ) : (
            <>
              <p>
                使用 Ctrl+O 或 ⌘O 导入文字版 PDF、DOCX、EPUB 或 TXT 教材。可以同时添加 JSON
                题库，也可以稍后添加。
              </p>
              <p>
                导入第二份资料后会显示「全部资料」。单击一行可预览，双击打开。向下滚动后，可用顶部按钮打开选中的教材、练习或笔记。用
                Ctrl+F 或 ⌘F 搜索，按上下方向键选书，按 Enter 打开。
              </p>
              <p>
                阅读位置显示当前小节或页码。掌握进度按答对的题数占比排序，全部答对且没有重答草稿时归入「全部掌握」。
              </p>
              <p>
                从资料卡可以继续练习、订正错题或查看笔记。已有作答或草稿时，确认更换题库后才会清空该教材的练习记录。
              </p>
            </>
          )}
          <p className="text-muted-foreground border-control-border border-t pt-3 text-xs">
            刷新页面会清空本次导入的资料、学习记录和笔记。
          </p>
        </div>
        <DialogFooter className="shrink-0">
          <DialogClose asChild>
            <Button type="button">{reading ? "回到学习" : "回到资料库"}</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
