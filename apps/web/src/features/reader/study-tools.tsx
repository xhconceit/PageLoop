import { Button } from "@pageloop/ui/components/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@pageloop/ui/components/dialog";
import { Icon } from "@pageloop/ui/components/icon";
import { Segment, Segments } from "@pageloop/ui/components/segments";
import { type KeyboardEventHandler, type ReactNode, type Ref, useRef } from "react";
import type { ReadingNote } from "./reader-store";

const tools = [
  { id: "practice", label: "练习", icon: "square-check" },
  { id: "notes", label: "笔记", icon: "pencil-line" },
] as const;

export type StudyTool = (typeof tools)[number]["id"];
export type ReadSource = (source?: ReadingNote | "current") => void;

type RailProps = {
  ref: Ref<HTMLElement>;
  active: StudyTool | null;
  onSelect: (tool: StudyTool) => void;
  onKeyDown: KeyboardEventHandler<HTMLElement>;
};

export function StudyRail({ ref, active, onSelect, onKeyDown }: RailProps) {
  return (
    <nav
      ref={ref}
      aria-label="学习工具"
      onKeyDown={onKeyDown}
      className="border-control-border bg-practice-surface/65 absolute inset-y-0 left-full ml-3 flex w-(--rail) justify-center border-l py-3"
    >
      <Segments
        variant="elevated"
        orientation="vertical"
        size="sm"
        shape="rect"
        className="h-fit border-0 bg-transparent p-0 shadow-none dark:bg-transparent"
      >
        {tools.map(({ id, label, icon }) => (
          <Segment
            key={id}
            className="h-11.5 w-9 flex-col gap-1 px-0"
            id={`open-${id}`}
            aria-expanded={active === id}
            aria-pressed={active === id}
            aria-controls={id}
            tabIndex={active && active !== id ? -1 : 0}
            title={`${active === id ? "关闭" : "打开"}${label}`}
            onClick={() => onSelect(id)}
            onKeyDown={(event) => {
              if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
                return;
              }
              event.preventDefault();
              const next = id === "practice" ? "notes" : "practice";
              event.currentTarget.parentElement
                ?.querySelector<HTMLButtonElement>(`[aria-controls="${next}"]`)
                ?.focus();
              if (active !== next) {
                onSelect(next);
              }
            }}
          >
            <Icon name={icon} />
            {label}
          </Segment>
        ))}
      </Segments>
    </nav>
  );
}

type DrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tool: StudyTool;
  onSelect: (tool: StudyTool) => void;
  onRead: ReadSource;
  children: (read: ReadSource) => ReactNode;
};

export function StudyDrawer({ open, onOpenChange, tool, onSelect, children, onRead }: DrawerProps) {
  const opener = useRef<HTMLButtonElement>(null);
  const activeButton = useRef<HTMLButtonElement>(null);
  const afterClose = useRef<(() => void) | null>(null);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <nav
        aria-label="学习工具"
        className="border-control-border flex justify-evenly border-t py-1"
      >
        {tools.map(({ id, label, icon }) => (
          <Button
            key={id}
            ref={id === tool ? activeButton : undefined}
            type="button"
            variant="tool"
            className="h-10 w-2/5 border-0 bg-transparent"
            aria-haspopup="dialog"
            id={`open-${id}`}
            aria-expanded={open && tool === id}
            onClick={(event) => {
              opener.current = event.currentTarget;
              onSelect(id);
              onOpenChange(true);
            }}
          >
            <Icon name={icon} />
            {label}
          </Button>
        ))}
      </nav>
      <DialogContent
        aria-describedby={undefined}
        className="bg-practice-surface slide-in-from-right slide-out-to-right zoom-in-100 zoom-out-100 absolute inset-y-0 right-0 h-full gap-0 overflow-hidden rounded-none border-0 p-0 sm:p-0"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (afterClose.current) {
            // 等抽屉解除焦点限制，再定位正文。
            opener.current = null;
            afterClose.current();
            afterClose.current = null;
          } else {
            // 从资料库直达时没有页内触发器，返回底部对应的工具按钮。
            (opener.current ?? activeButton.current)?.focus({ preventScroll: true });
          }
        }}
      >
        <DialogTitle className="sr-only">学习工具</DialogTitle>
        <div className="border-control-border bg-background flex shrink-0 items-center justify-between border-b px-4 py-2">
          <Segments
            variant="outline"
            size="sm"
            value={tool}
            onValueChange={(next) => onSelect(next === "notes" ? "notes" : "practice")}
          >
            {tools.map(({ id, label, icon }) => (
              <Segment key={id} value={id} className="h-8 gap-1.5 px-2 sm:px-4">
                <Icon name={icon} />
                {label}
              </Segment>
            ))}
          </Segments>
          <DialogClose asChild>
            <Button type="button" variant="tool" shape="circle" size="sm" aria-label="关闭">
              <Icon name="x" />
            </Button>
          </DialogClose>
        </div>
        {children((note) => {
          afterClose.current = () => onRead(note);
          onOpenChange(false);
        })}
      </DialogContent>
    </Dialog>
  );
}
