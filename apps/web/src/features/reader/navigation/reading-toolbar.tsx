import { Button } from "@pageloop/ui/components/button";
import { Checkbox } from "@pageloop/ui/components/checkbox";
import { Icon } from "@pageloop/ui/components/icon";
import { Segment, Segments } from "@pageloop/ui/components/segments";
import { useOverlayTouchGuard } from "@pageloop/ui/hooks/use-overlay-touch-guard";
import { cn } from "@pageloop/ui/lib/utils";
import { type KeyboardEvent, type Ref, useRef } from "react";
import { nextRow, useListFocus } from "../../../hooks/use-list-focus";
import type { LibraryMaterial } from "../../../state/material";
import { sourceLabel } from "../../../state/selectors";
import { useStudyStore } from "../../../state/study-store";
import { readingGutter, studyScroll } from "../../../study/study-styles";
import type { PdfDisplay, PdfMode } from "../pdf/use-pdf-display";

const sizes = ["小", "标准", "大", "特大"];
const sizeKey = "pageloop-reading-size";
const zooms = ["75%", "100%", "150%", "200%"];
const zoomKey = "pageloop-pdf-zoom";

export function initialSize(pdf: boolean) {
  try {
    const stored = localStorage.getItem(pdf ? zoomKey : sizeKey);
    if (stored && (pdf ? zooms : sizes).includes(stored)) {
      return stored;
    }
  } catch {
    // 不允许使用本地存储时沿用默认字号。
  }
  return pdf ? "100%" : "标准";
}

type ToolbarProps = {
  material: Pick<LibraryMaterial, "book" | "selectedSectionIndex">;
  pdfDisplay: PdfDisplay | undefined;
  size: string;
  pdfTools: Ref<HTMLSpanElement>;
  onSizeChange: (value: string) => void;
  onSectionStart: () => void;
};

// 原生浮层相对视口定位，各菜单共用阅读工具栏的右边缘。
const popoverStyle = cn(
  "md-plus:right-49/100 md-plus:mr-13 md-plus:group-data-[collapsed=right]/panes:right-10 fixed inset-auto top-24 right-4 m-0",
  "border-control-border bg-background text-foreground max-h-[60dvh] max-w-9/10 overflow-auto overscroll-contain rounded-xl border p-2 shadow-md",
);

const toolStyle =
  "h-8.5 min-w-8.5 pointer-coarse:h-10 pointer-coarse:min-w-10 border-0 bg-transparent px-2.5 hover:bg-practice-surface has-[+:popover-open]:bg-accent-soft has-[+:popover-open]:text-brand-accent";

const directoryIndent = ["ps-0", "ps-3", "ps-6", "ps-9", "ps-12"];

export function ReadingToolbar({
  material,
  size,
  pdfDisplay,
  pdfTools,
  onSizeChange,
  onSectionStart,
}: ToolbarProps) {
  const { book, selectedSectionIndex: index } = material;
  const pdf = book.format === "PDF";
  const section = book.sections[index]?.title;
  const page = pdf ? sourceLabel(book, index) : null;
  const title = page && section && page !== section ? `${page} · ${section}` : section;
  return (
    <header
      className={`${readingGutter} border-control-border @container flex min-h-12.5 shrink-0 flex-wrap items-center gap-x-1 border-b`}
    >
      <Icon name="book" className="text-muted-foreground mr-1 @max-sm:hidden" />
      <span className="md-plus:text-md min-w-0 flex-1 truncate text-sm font-semibold" title={title}>
        {page && section && page !== section ? (
          <>
            <span className="@max-sm:hidden">{page} · </span>
            {section}
          </>
        ) : (
          section
        )}
      </span>
      {pdf ? <span ref={pdfTools} className="peer/tools contents" /> : null}
      {pdfDisplay ? <DisplayMenu display={pdfDisplay} /> : null}
      {pdfDisplay?.mode !== "fit" ? (
        <SizeMenu pdf={pdfDisplay?.mode === "original"} size={size} onSizeChange={onSizeChange} />
      ) : null}
      <SectionDirectory material={material} onSectionStart={onSectionStart} />
    </header>
  );
}

const displayOptions = [
  {
    mode: "original",
    label: "原版阅读",
    short: "原版",
    hint: "保留原图和排版，自由缩放",
    icon: "file",
  },
  {
    mode: "fit",
    label: "适合整页",
    short: "整页",
    hint: "整页显示，随窗口自动缩放",
    icon: "panel-left",
  },
  {
    mode: "text",
    label: "文字重排",
    short: "文字",
    hint: "可调字号，扫描页在本机识别",
    icon: "book",
  },
] as const;

function DisplayMenu({ display }: { display: PdfDisplay }) {
  const touchGuard = useOverlayTouchGuard();
  const menu = useRef<HTMLFieldSetElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { register, focus } = useListFocus<PdfMode>();
  const current = displayOptions.find((option) => option.mode === display.mode);

  function browse(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    ) {
      return;
    }
    const next = nextRow(event.key, index, displayOptions.length);
    const option = next === undefined ? undefined : displayOptions[next];
    if (option) {
      event.preventDefault();
      focus(option.mode);
    }
  }

  return (
    <>
      <Button
        ref={trigger}
        type="button"
        variant="tool"
        className={cn(toolStyle, "gap-1 px-2 text-sm @max-sm:peer-has-aria-pressed/tools:hidden")}
        popoverTarget="pdf-display"
        aria-label="PDF 显示方式"
        title={`PDF 显示方式 · ${current?.label}`}
      >
        {current?.short}
        <Icon name="chevron-down" size="sm" />
      </Button>
      <fieldset
        {...touchGuard}
        ref={menu}
        id="pdf-display"
        popover="auto"
        aria-label="PDF 显示方式"
        className={cn(popoverStyle, "max-h-3/4 w-66 min-w-0")}
        onToggle={(event) => {
          if (event.newState === "open") {
            focus(display.mode);
          }
        }}
      >
        <p className="text-muted-foreground px-2.5 py-2 text-xs font-semibold">显示方式</p>
        {displayOptions.map(({ mode, label, hint, icon }, index) => (
          <Button
            key={mode}
            ref={(node) => register(mode, node)}
            type="button"
            variant="tool"
            aria-label={label}
            aria-pressed={display.mode === mode}
            aria-describedby={`pdf-display-${mode}`}
            className="text-foreground hover:bg-practice-surface aria-pressed:bg-accent-soft aria-pressed:text-brand-accent h-auto w-full justify-start gap-2.5 rounded-lg border-0 bg-transparent px-2.5 py-2.5 text-left whitespace-normal"
            onKeyDown={(event) => browse(event, index)}
            onClick={() => {
              display.changeMode(mode);
              menu.current?.hidePopover();
              trigger.current?.focus();
            }}
          >
            <Icon name={icon} size="lg" />
            <span className="flex flex-1 flex-col gap-1">
              <span className="text-sm font-medium">{label}</span>
              <span
                id={`pdf-display-${mode}`}
                className="text-muted-foreground text-xs font-normal"
              >
                {hint}
              </span>
            </span>
            {display.mode === mode ? <Icon name="check" /> : null}
          </Button>
        ))}
        {display.mode !== "text" ? (
          <>
            <PageEffectMenu display={display} />
            <label className="border-control-border mt-2 flex min-h-11 cursor-pointer items-center gap-2.5 border-t px-2.5 pt-2 text-sm">
              <Icon name="moon" size="lg" />
              <span className="flex-1">夜间纸张</span>
              <Checkbox
                checked={display.night}
                onChange={(event) => display.changeNight(event.currentTarget.checked)}
              />
            </label>
          </>
        ) : null}
      </fieldset>
    </>
  );
}

const effectHints = {
  slide: "两页并排，一起移动",
  cover: "新页从侧面滑入，盖住当前页",
  none: "直接切换到新页",
};

function PageEffectMenu({ display }: { display: PdfDisplay }) {
  return (
    <div className="border-control-border mt-2 border-t px-2.5 pt-3">
      <p className="text-muted-foreground mb-2 text-xs font-semibold">翻页效果</p>
      <Segments
        role="group"
        aria-label="翻页效果"
        aria-describedby="pdf-effect-hint"
        variant="outline"
        shape="rect"
        className="flex"
        value={display.effect}
        onValueChange={display.changeEffect}
      >
        <Segment value="slide" className="h-9 flex-1 px-1 text-sm">
          平移
        </Segment>
        <Segment value="cover" className="h-9 flex-1 px-1 text-sm">
          覆盖
        </Segment>
        <Segment value="none" className="h-9 flex-1 px-1 text-sm">
          无动画
        </Segment>
      </Segments>
      <p id="pdf-effect-hint" className="text-muted-foreground mt-2 text-xs">
        <span className="motion-reduce:hidden">{effectHints[display.effect]}</span>
        <span className="hidden motion-reduce:inline">系统已开启减少动态效果，直接切页</span>
      </p>
    </div>
  );
}

function SizeMenu({
  pdf,
  size,
  onSizeChange,
}: Pick<ToolbarProps, "size" | "onSizeChange"> & { pdf: boolean }) {
  const sizeLabel = pdf ? "PDF 缩放" : "正文字号";
  const options = pdf ? zooms : sizes;
  const touchGuard = useOverlayTouchGuard();
  const fontMenu = useRef<HTMLDivElement>(null);
  const fontButton = useRef<HTMLButtonElement>(null);
  const activeSize = useRef<HTMLButtonElement>(null);

  function closeMenu() {
    fontMenu.current?.hidePopover();
    fontButton.current?.focus();
  }

  function chooseSize(label: string) {
    if (!options.includes(label)) {
      return;
    }
    onSizeChange(label);
    closeMenu();
    try {
      localStorage.setItem(pdf ? zoomKey : sizeKey, label);
    } catch {
      // 存储不可用不影响本次阅读。
    }
  }

  return (
    <>
      <Button
        ref={fontButton}
        type="button"
        variant="tool"
        className={toolStyle}
        popoverTarget="reader-size"
        aria-label={sizeLabel}
        title={sizeLabel}
      >
        <span className={pdf ? "text-sm" : "text-sm font-medium tracking-tight"}>
          {pdf ? size : "Aa"}
        </span>
      </Button>
      <div
        {...touchGuard}
        ref={fontMenu}
        id="reader-size"
        className={`${popoverStyle} w-57 pt-4`}
        popover="auto"
        onToggle={(event) => {
          if (event.newState === "open") {
            activeSize.current?.focus({ preventScroll: true });
          }
        }}
      >
        <p className="text-muted-foreground mb-2 px-2 text-xs font-semibold">{sizeLabel}</p>
        <Segments
          variant="elevated"
          shape="rect"
          value={size}
          onValueChange={chooseSize}
          role="group"
          aria-label={sizeLabel}
          className="flex justify-between border-0 bg-transparent p-0 shadow-none dark:bg-transparent"
        >
          {options.map((value) => {
            const label = value === "100%" ? "适宽" : value;
            return (
              <Segment
                key={value}
                ref={value === size ? activeSize : undefined}
                value={value}
                className="text-foreground h-11 flex-1 px-1 text-sm font-normal"
                title={value === "100%" ? "适宽（100%）" : undefined}
                onClick={value === size ? closeMenu : undefined}
              >
                {label}
              </Segment>
            );
          })}
        </Segments>
      </div>
    </>
  );
}

function SectionDirectory({
  material,
  onSectionStart,
}: Pick<ToolbarProps, "material" | "onSectionStart">) {
  const { book, selectedSectionIndex: index } = material;
  const pdf = book.format === "PDF";
  const selectSection = useStudyStore((state) => state.selectSection);
  const touchGuard = useOverlayTouchGuard();
  const directory = useRef<HTMLElement>(null);
  const directoryButton = useRef<HTMLButtonElement>(null);
  const { register, focus } = useListFocus<number>();

  function focusSection(target: number, block: ScrollLogicalPosition) {
    const section = book.sections[target];
    if (section) {
      focus(section.startLine, { preventScroll: true })?.scrollIntoView({
        block,
        inline: "nearest",
      });
    }
  }

  function browseDirectory(event: KeyboardEvent<HTMLButtonElement>, from: number) {
    if (
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.defaultPrevented ||
      event.nativeEvent.isComposing
    ) {
      return;
    }
    const next = nextRow(event.key, from, book.sections.length);
    if (next !== undefined) {
      event.preventDefault();
      focusSection(next, "nearest");
    }
  }

  function chooseSection(target: number) {
    if (target === index) {
      onSectionStart();
    } else {
      selectSection(target);
    }
    directory.current?.hidePopover();
    directoryButton.current?.focus();
  }

  return (
    <>
      <Button
        ref={directoryButton}
        type="button"
        variant="tool"
        className={toolStyle}
        popoverTarget="reader-directory"
      >
        目录
      </Button>
      <nav
        {...touchGuard}
        ref={directory}
        id="reader-directory"
        aria-label={pdf ? "页码目录" : "小节目录"}
        popover="auto"
        className={`${popoverStyle} ${studyScroll} w-72.5 scroll-pt-11.5 pt-0`}
        onToggle={(event) => {
          if (event.newState === "open") {
            focusSection(index, "center");
          }
        }}
      >
        <h2 className="bg-background text-muted-foreground sticky top-0 flex justify-between px-2 pt-4 pb-2.5 text-xs font-semibold">
          目录导航
          <span className="font-normal">
            共 {book.sections.length} {pdf ? "页" : "节"}
          </span>
        </h2>
        <ol>
          {book.sections.map((item, i) => {
            const depth = item.title.split(/\s/, 1)[0]?.split(".").length ?? 0;
            return (
              <li key={item.startLine}>
                <button
                  type="button"
                  ref={(button) => register(item.startLine, button)}
                  onKeyDown={(event) => browseDirectory(event, i)}
                  aria-current={i === index ? "location" : undefined}
                  className="hover:bg-practice-surface aria-[current=location]:bg-accent-soft aria-[current=location]:text-brand-accent focus-visible:outline-brand-accent flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left text-sm wrap-anywhere focus-visible:outline-2 focus-visible:-outline-offset-2 aria-[current=location]:font-medium"
                  onClick={() => chooseSection(i)}
                >
                  <span
                    className={
                      directoryIndent[Math.min(directoryIndent.length - 1, Math.max(0, depth - 2))]
                    }
                  >
                    {item.title}
                  </span>
                  <span aria-hidden="true" className="text-muted-foreground shrink-0 tabular-nums">
                    {i + 1}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
    </>
  );
}
