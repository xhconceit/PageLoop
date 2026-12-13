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
  const bookTitle = useReaderStore((state) => state.materials[0]?.book.title);
  const isReader = useMatch("/reader") !== null && bookTitle !== undefined;
  const title = isReader ? bookTitle : importing ? "PageLoop · 导入学习资料" : "PageLoop · 资料库";

  return (
    <header className="bg-background border-control-border title-bar-columns from-background to-practice-surface grid h-11 shrink-0 items-center gap-2 border-b bg-linear-to-b px-3 select-none">
      <div className="justify-self-start">
        {isReader ? (
          <Button
            variant="tool"
            size="xs"
            className="border-transparent bg-transparent px-1.5 font-normal"
            asChild
          >
            <Link
              to="/"
              state={{ fromReader: true }}
              aria-label="返回资料库首页"
              title="返回资料库"
            >
              <Icon name="chevron-left" />
              <span className="hidden sm:inline">资料库</span>
            </Link>
          </Button>
        ) : (
          <span className="text-muted-foreground text-xxs hidden items-center gap-1.5 font-normal sm:flex">
            <Icon name="book" size="sm" />
            资料库
          </span>
        )}
      </div>
      <div
        className="text-foreground title-bar-width justify-self-center truncate text-xs font-semibold"
        title={title}
      >
        {title}
      </div>
      <div className="flex items-center gap-2 justify-self-end">
        <Button
          type="button"
          variant="secondary"
          size="xs"
          shape="pill"
          aria-pressed={dark}
          onClick={toggleTheme}
          className="aria-pressed:bg-accent-soft aria-pressed:text-brand-accent"
        >
          深色模式
        </Button>
        <UsageGuide reading={isReader} />
      </div>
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
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>使用帮助</DialogTitle>
          <DialogDescription>
            {reading ? "阅读、练习与笔记" : "导入与打开学习资料"}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm leading-relaxed font-normal">
          {reading ? (
            <>
              <p>
                点击「目录」切换小节或页码。选中文字可高亮、加下划线或写摘录笔记，页脚的「记笔记」可记录整节或整页的想法。
              </p>
              <p className="desktop:block hidden">
                点击右侧的「练习」或「笔记」切换面板，使用分隔线上的箭头收起一栏或恢复双栏。
              </p>
              <p className="desktop:hidden">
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
                单击一行可预览资料，双击打开。用 Ctrl+F 或 ⌘F 搜索，按上下方向键选书，按 Enter
                打开。
              </p>
              <p>从资料卡可以继续练习、订正错题或查看笔记。更换题库会清空该教材的练习记录。</p>
            </>
          )}
          <p className="text-muted-foreground border-control-border border-t pt-3 text-xs">
            刷新页面会清空本次导入的资料、学习记录和笔记。
          </p>
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button">{reading ? "回到学习" : "回到资料库"}</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
