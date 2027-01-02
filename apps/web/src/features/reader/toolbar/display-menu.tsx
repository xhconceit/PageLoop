import { Button } from "@pageloop/ui/components/button";
import { Checkbox } from "@pageloop/ui/components/checkbox";
import { Icon } from "@pageloop/ui/components/icon";
import { Segment, Segments } from "@pageloop/ui/components/segments";
import { useOverlayTouchGuard } from "@pageloop/ui/hooks/use-overlay-touch-guard";
import { cn } from "@pageloop/ui/lib/utils";
import { type KeyboardEvent, useRef } from "react";
import { nextRow, useListFocus } from "../../../shared/hooks/use-list-focus";
import type { PdfDisplay, PdfMode } from "../pdf/use-pdf-display";
import { popoverStyle, toolStyle } from "./toolbar-styles";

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

export function DisplayMenu({ display }: { display: PdfDisplay }) {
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
