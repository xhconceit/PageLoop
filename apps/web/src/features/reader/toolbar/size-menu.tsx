import { Button } from "@pageloop/ui/components/button";
import { Segment, Segments } from "@pageloop/ui/components/segments";
import { useOverlayTouchGuard } from "@pageloop/ui/hooks/use-overlay-touch-guard";
import { useRef } from "react";
import { popoverStyle, toolStyle } from "./toolbar-styles";
import type { ReadingSize } from "./use-reading-size";

export function SizeMenu({ size }: { size: ReadingSize }) {
  const { isZoom, value: current, options, change } = size;
  const sizeLabel = isZoom ? "PDF 缩放" : "正文字号";
  const touchGuard = useOverlayTouchGuard();
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const activeSize = useRef<HTMLButtonElement>(null);

  function closeMenu() {
    menu.current?.hidePopover();
    trigger.current?.focus();
  }

  function chooseSize(label: string) {
    change(label);
    closeMenu();
  }

  return (
    <>
      <Button
        ref={trigger}
        type="button"
        variant="tool"
        className={toolStyle}
        popoverTarget="reader-size"
        aria-label={sizeLabel}
        title={sizeLabel}
      >
        <span className={isZoom ? "text-sm" : "text-sm font-medium tracking-tight"}>
          {isZoom ? current : "Aa"}
        </span>
      </Button>
      <div
        {...touchGuard}
        ref={menu}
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
          value={current}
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
                ref={value === current ? activeSize : undefined}
                value={value}
                className="text-foreground h-11 flex-1 px-1 text-sm font-normal"
                title={value === "100%" ? "适宽（100%）" : undefined}
                onClick={value === current ? closeMenu : undefined}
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
