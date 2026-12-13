import { Button } from "@pageloop/ui/components/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@pageloop/ui/components/dialog";
import { Icon } from "@pageloop/ui/components/icon";
import { Segment, Segments } from "@pageloop/ui/components/segments";
import {
  type KeyboardEventHandler,
  type ReactNode,
  type Ref,
  useEffect,
  useRef,
  useState,
} from "react";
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
            className="h-11.5 w-9 flex-col gap-1 px-0"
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

type DrawerState = "closed" | "requested" | "open" | "closing";

export function useStudyDrawer(initialRequest: boolean) {
  const [state, setState] = useState<DrawerState>(initialRequest ? "requested" : "closed");
  const bar = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const afterClose = useRef<(() => void) | null>(null);

  // 仅在直达或打开抽屉期间关注实际入口。工具栏隐藏时解除模态，之后重新出现也不重开。
  const watchBar = state === "requested" || state === "open";
  useEffect(() => {
    const toolbar = bar.current;
    if (!watchBar || !toolbar) {
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) {
        opener.current = null;
        setState("closed");
      } else {
        setState((current) => (current === "requested" ? "open" : current));
      }
    });
    observer.observe(toolbar);
    return () => observer.disconnect();
  }, [watchBar]);

  return {
    bar,
    open: state === "open",
    active: state === "open" || state === "closing",
    requestOpen() {
      if (state === "closed") {
        setState("requested");
      }
    },
    openFrom(button: HTMLButtonElement) {
      opener.current = button;
      setState("open");
    },
    close(read?: () => void) {
      afterClose.current = read ?? null;
      setState("closing");
    },
    finishClose() {
      setState("closed");
      // 等抽屉解除焦点限制，再定位正文或返回打开它的按钮。
      if (afterClose.current) {
        afterClose.current();
        afterClose.current = null;
      } else {
        const button =
          opener.current ?? bar.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]');
        button?.focus({ preventScroll: true });
      }
      opener.current = null;
    },
  };
}

type BarProps = {
  ref: Ref<HTMLElement>;
  active: StudyTool | null;
  onSelect: (tool: StudyTool, button: HTMLButtonElement) => void;
};

export function StudyBar({ ref, active, onSelect }: BarProps) {
  return (
    <nav
      ref={ref}
      aria-label="学习工具"
      className="border-control-border md-plus:hidden flex justify-evenly border-t py-1"
    >
      {tools.map(({ id, label, icon }) => (
        <Button
          key={id}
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
  onClose: () => void;
  onClosed: () => void;
  tool: StudyTool;
  onSelect: (tool: StudyTool) => void;
  children: ReactNode;
};

export function StudyDrawer({ open, onClose, onClosed, tool, onSelect, children }: DrawerProps) {
  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent
        aria-describedby={undefined}
        className="bg-practice-surface slide-in-from-right slide-out-to-right zoom-in-100 zoom-out-100 absolute inset-y-0 right-0 h-full gap-0 overflow-hidden rounded-none border-0 p-0 sm:p-0"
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
        {children}
      </DialogContent>
    </Dialog>
  );
}
