import { Button } from "@pageloop/ui/components/button";
import { useOverlayTouchGuard } from "@pageloop/ui/hooks/use-overlay-touch-guard";
import { type KeyboardEvent, useRef } from "react";
import type { LibraryMaterial } from "../../../data/state/material";
import { useStudyStore } from "../../../data/state/study-store";
import { nextRow, useListFocus } from "../../../shared/hooks/use-list-focus";
import { studyScroll } from "../../../shared/study/study-styles";
import { popoverStyle, toolStyle } from "./toolbar-styles";

const directoryIndent = ["ps-0", "ps-3", "ps-6", "ps-9", "ps-12"];

export type SectionDirectoryProps = {
  material: Pick<LibraryMaterial, "book" | "selectedSectionIndex">;
  onSectionStart: () => void;
};

export function SectionDirectory({ material, onSectionStart }: SectionDirectoryProps) {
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
