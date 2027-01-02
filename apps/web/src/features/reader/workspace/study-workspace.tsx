import type { QuizQuestion } from "@pageloop/quiz";
import { Expander } from "@pageloop/ui/components/expander";
import { focusOnHide } from "@pageloop/ui/lib/focus-on-hide";
import { cn } from "@pageloop/ui/lib/utils";
import type { LibraryMaterial, ReadingNote } from "../../../data/state/material";
import type { ReaderPanel } from "../../../shared/study/reader-entry";
import { NoteDialog } from "../../notes/note-dialog";
import { useReadingNavigation } from "../navigation/use-reading-navigation";
import { usePdfDisplay } from "../pdf/use-pdf-display";
import { ReadingPane } from "../reading-pane";
import { StudyPanels } from "./study-panels";
import { StudyBar, StudyDrawer, StudyRail, useStudyButtons } from "./study-tools";
import { useNoteEditor } from "./use-note-editor";
import { useStudyDrawer } from "./use-study-drawer";
import { useStudyLayout } from "./use-study-layout";

// 全宽时保留完整点击区域。支持悬停的设备在鼠标移开且没有键盘焦点时只显示小轮廓。
const restoreHandle = cn(
  "**:data-[slot=button]:after:-inset-1.25",
  "before:border-control-border before:bg-control before:absolute before:inset-2.75 before:hidden before:rounded-full before:border before:shadow-xs",
  "[@media(hover)]:[&:not(:hover,:has(:focus-visible))]:before:block",
  "[@media(hover)]:[&:not(:hover,:has(:focus-visible))]:border-transparent",
  "[@media(hover)]:[&:not(:hover,:has(:focus-visible))]:bg-transparent",
  "[@media(hover)]:[&:not(:hover,:has(:focus-visible))]:shadow-none",
  "[@media(hover)]:[&:not(:hover,:has(:focus-visible))]:**:data-[slot=button]:bg-transparent",
);

type StudyProps = {
  initialPanel: ReaderPanel | undefined;
  material: Pick<LibraryMaterial, "id" | "book" | "selectedSectionIndex" | "quiz">;
  question: QuizQuestion | undefined;
  section: LibraryMaterial["book"]["sections"][number];
};

export function StudyWorkspace({ material, section, question, initialPanel }: StudyProps) {
  const pdfDisplay = usePdfDisplay();
  const layout = useStudyLayout(initialPanel === "notes" ? "notes" : "practice");
  const { tool, collapsed, rail } = layout;
  const buttons = useStudyButtons();
  const editor = useNoteEditor(buttons.notes);
  const { bar, ...drawer } = useStudyDrawer(
    initialPanel !== undefined,
    editor.request ? undefined : rail[tool],
  );
  const { reader, review, target, locateSource, pendingReturn } = useReadingNavigation({
    quiz: material.quiz,
    question,
    initialReview: initialPanel === "mistakes",
    openPractice() {
      layout.openForRetry();
      return drawer.openForRetry();
    },
  });

  function returnToText(note?: ReadingNote | "current") {
    if (note && note !== "current" && note.area) {
      pdfDisplay.revealArea();
    }
    layout.revealReader();
    locateSource(note);
  }

  const panels = (
    <StudyPanels
      notesRef={editor.notesRef}
      review={review}
      tool={tool}
      readerVisible={!drawer.active && collapsed !== "left"}
      onRead={drawer.active ? (note) => drawer.close(() => returnToText(note)) : returnToText}
      onEdit={editor.open}
      onCloseNotes={drawer.active ? undefined : layout.closePanel}
    />
  );

  return (
    <main className="md-plus:flex-row flex h-full min-h-0 flex-col overflow-hidden">
      {/* 双栏时教材占 51%，面板占 47%，手柄贴着面板左沿。 */}
      <div
        className="group/panes md-plus:ms-4 md-plus:me-14.5 relative min-h-0 min-w-0 flex-1 xl:ms-5 2xl:ms-6"
        data-collapsed={collapsed}
      >
        <ReadingPane
          pdfDisplay={material.book.format === "PDF" ? pdfDisplay : undefined}
          onBlur={(event) => focusOnHide(event, rail[tool].current)}
          material={material}
          section={section}
          ref={reader}
          question={target}
          onLocate={() => returnToText()}
          returnNumber={pendingReturn}
          onReturn={review.retry}
          editingNote={Boolean(editor.request)}
          onOpenNote={editor.open}
        />
        <div className="motion-safe:ease-layout md-plus:flex absolute top-1/2 right-47/100 z-1 hidden translate-x-1/2 -translate-y-1/2 group-data-[collapsed=left]/panes:right-full group-data-[collapsed=left]/panes:-mr-5 group-data-[collapsed=right]/panes:right-5 motion-safe:transition-[right,margin-right] motion-safe:duration-210">
          <Expander
            onBlur={(event) => focusOnHide(event, buttons[tool].current)}
            className={collapsed ? restoreHandle : undefined}
            collapsed={collapsed}
            controls={{ left: "reading-pane", right: "study-panel" }}
            onCollapsedChange={layout.changeCollapsed}
            onKeyDown={layout.handleEscape}
          />
        </div>
        <StudyRail
          buttons={rail}
          alternate={buttons}
          active={collapsed === "right" ? null : tool}
          onSelect={layout.toggleOnRail}
          onKeyDown={layout.handleEscape}
        />
        {drawer.active ? (
          <StudyDrawer
            open={drawer.open}
            initialFocus={drawer.focusPrompt ? review.heading : undefined}
            onClose={() => drawer.close()}
            onClosed={() => drawer.finishClose(buttons[tool].current)}
            tool={tool}
            onSelect={layout.selectInDrawer}
          >
            {panels}
          </StudyDrawer>
        ) : (
          <aside
            id="study-panel"
            onBlur={(event) => focusOnHide(event, buttons[tool].current)}
            aria-label="学习面板"
            className="bg-practice-surface motion-safe:ease-layout md-plus:block absolute inset-y-3 right-0 hidden w-47/100 overflow-hidden rounded-xl group-data-[collapsed=left]/panes:w-full inert:invisible motion-safe:transition-[width] motion-safe:duration-210"
            inert={collapsed === "right"}
            onKeyDown={layout.handleEscape}
          >
            {panels}
          </aside>
        )}
      </div>
      <StudyBar
        ref={bar}
        buttons={buttons}
        alternate={rail}
        active={drawer.active ? tool : null}
        onSelect={(next, button) => {
          layout.selectInDrawer(next);
          drawer.openFrom(button);
        }}
      />
      {editor.request ? (
        <NoteDialog material={material} request={editor.request} onClose={editor.close} />
      ) : null}
    </main>
  );
}
