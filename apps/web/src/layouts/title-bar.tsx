import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { Link, useMatch } from "react-router";
import { useReaderStore } from "../features/reader/reader-store";
import { useTheme } from "../hooks/use-theme";

export function TitleBar() {
  const { dark, toggleTheme } = useTheme();
  const bookTitle = useReaderStore((state) => state.materials[0]?.book.title);
  const isReader = useMatch("/reader") !== null && bookTitle !== undefined;
  const title = isReader ? bookTitle : "PageLoop · 资料库";

  return (
    <header className="bg-background border-control-border title-bar-columns grid h-11 shrink-0 items-center gap-3 border-b px-3 select-none">
      {/* 左侧区域 */}
      <div className="justify-self-start">
        {isReader ? (
          <Button variant="tool" size="xs" asChild>
            <Link to="/">
              <Icon name="chevron-left" />
              首页
            </Link>
          </Button>
        ) : (
          <span className="text-muted-foreground text-xs">PageLoop</span>
        )}
      </div>

      {/* 中间区域 */}
      <div
        className="text-foreground title-bar-width justify-self-center truncate text-xs font-semibold"
        title={title}
      >
        {title}
      </div>

      {/* 右侧区域 */}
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
        <Button
          type="button"
          variant="tool"
          size="xs"
          shape="circle"
          aria-label="使用帮助"
          popoverTarget="reader-help"
        >
          ?
        </Button>

        <div
          id="reader-help"
          popover="auto"
          className="bg-background text-foreground border-control-border m-auto max-w-sm rounded-lg border p-5 shadow-lg"
        >
          <h2 className="mb-3 font-semibold">使用帮助</h2>
          <p className="text-muted-foreground text-sm leading-relaxed">
            导入 TXT 教材时可以同时选择 JSON
            题库。点击目录中的小节即可阅读。返回资料库后，在「全部资料」中切换教材。刷新页面会清空本次导入的资料和进度。
          </p>
        </div>
      </div>
    </header>
  );
}
