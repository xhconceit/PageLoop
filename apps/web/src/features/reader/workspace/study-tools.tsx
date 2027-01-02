import { Button } from "@pageloop/ui/components/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@pageloop/ui/components/dialog";
import { Icon } from "@pageloop/ui/components/icon";
import { Segment, Segments } from "@pageloop/ui/components/segments";
import { focusOnHide } from "@pageloop/ui/lib/focus-on-hide";
import { type KeyboardEventHandler, type ReactNode, type Ref, type RefObject, useRef } from "react";
import type { ReadingNote } from "../../../data/state/material";

const tools = [
  { id: "practice", label: "练习", icon: "square-check" },
  { id: "notes", label: "笔记", icon: "pencil-line" },
] as const;

export type StudyTool = (typeof tools)[number]["id"];
export type ReadSource = (source?: ReadingNote | "current") => void;

export function useStudyButtons() {
  const practice = useRef<HTMLButtonElement>(null);
  const notes = useRef<HTMLButtonElement>(null);
  return { practice, notes };
}

type ToolProps = {
  buttons: ReturnType<typeof useStudyButtons>;
  alternate: ReturnType<typeof useStudyButtons>;
  active: StudyTool | null;
};

type RailProps = ToolProps & {
  onSelect: (tool: StudyTool) => void;
  onKeyDown: KeyboardEventHandler<HTMLElement>;
};

export function StudyRail({ buttons, alternate, active, onSelect, onKeyDown }: RailProps) {
  return (
    <nav
      aria-label="学习工具"
      onKeyDown={onKeyDown}
      className="border-control-border bg-practice-surface/65 md-plus:flex absolute inset-y-0 left-full ml-3 hidden w-11.5 justify-center border-l py-3"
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
            ref={buttons[id]}
            onBlur={(event) => focusOnHide(event, alternate[id].current)}
            className="h-11.5 w-9 flex-col gap-1 px-0"
            aria-expanded={active === id}
            aria-pressed={active === id}
            aria-controls={id}
            tabIndex={active && active !== id ? -1 : 0}
            title={`${active === id ? "关闭" : "打开"}${label}`}
            onClick={() => onSelect(id)}
            onKeyDown={(event) => {
              if (
                event.defaultPrevented ||
                event.nativeEvent.isComposing ||
                (event.key !== "ArrowDown" && event.key !== "ArrowUp")
              ) {
                return;
              }
              event.preventDefault();
              const next = id === "practice" ? "notes" : "practice";
              buttons[next].current?.focus();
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

type BarProps = ToolProps & {
  ref: Ref<HTMLElement>;
  onSelect: (tool: StudyTool, button: HTMLButtonElement) => void;
};

export function StudyBar({ ref, buttons, alternate, active, onSelect }: BarProps) {
  return (
    <nav
      ref={ref}
      aria-label="学习工具"
      className="border-control-border md-plus:hidden flex justify-evenly border-t py-1"
    >
      {tools.map(({ id, label, icon }) => (
        <Button
          key={id}
          ref={buttons[id]}
          onBlur={(event) => focusOnHide(event, alternate[id].current)}
          type="button"
          variant="tool"
          className="h-10 w-2/5 border-0 bg-transparent"
          aria-haspopup="dialog"
          id={`open-${id}`}
          aria-expanded={active === id}
          onClick={(event) => onSelect(id, event.currentTarget)}
        >
          <Icon name={icon} />
          {label}
        </Button>
      ))}
    </nav>
  );
}

type DrawerProps = {
  open: boolean;
  initialFocus: RefObject<HTMLHeadingElement | null> | undefined;
  onClose: () => void;
  onClosed: () => void;
  tool: StudyTool;
  onSelect: (tool: StudyTool) => void;
  children: ReactNode;
};

export function StudyDrawer({
  open,
  initialFocus,
  onClose,
  onClosed,
  tool,
  onSelect,
  children,
}: DrawerProps) {
  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent
        aria-describedby={undefined}
        className="bg-practice-surface slide-in-from-right slide-out-to-right zoom-in-100 zoom-out-100 absolute inset-y-0 right-0 h-full gap-0 overflow-hidden rounded-none border-0 p-0 sm:p-0"
        onOpenAutoFocus={(event) => {
          if (initialFocus?.current) {
            event.preventDefault();
            initialFocus.current.focus({ preventScroll: true });
          }
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (!open) {
            onClosed();
          }
        }}
      >
        <DialogTitle className="sr-only">学习工具</DialogTitle>
        <div className="border-control-border bg-background flex shrink-0 items-center justify-between border-b px-4 py-2">
          <Segments
            variant="outline"
            size="sm"
            value={tool}
            onValueChange={(next) => {
              if (next === "notes" || next === "practice") {
                onSelect(next);
              }
            }}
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
        {children}
      </DialogContent>
    </Dialog>
  );
}
