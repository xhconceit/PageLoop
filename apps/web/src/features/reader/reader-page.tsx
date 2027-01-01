import { questionInProgress } from "@pageloop/quiz/practice";
import { Expander, type ExpanderSide } from "@pageloop/ui/components/expander";
import { focusOnHide } from "@pageloop/ui/lib/focus-on-hide";
import { cn } from "@pageloop/ui/lib/utils";
import { type KeyboardEvent, useRef, useState } from "react";
import { Navigate, useLocation } from "react-router";
import { useShallow } from "zustand/react/shallow";
import { libraryPath } from "../../router/paths";
import type { LibraryMaterial, ReadingNote } from "../../state/material";
import { currentMaterial } from "../../state/selectors";
import { useStudyStore } from "../../state/study-store";
import { NoteDialog, type NoteRequest } from "../notes/note-dialog";
import type { NotesHandle } from "../notes/notes-panel";
import { useReadingNavigation } from "./navigation/use-reading-navigation";
import { usePdfDisplay } from "./pdf/use-pdf-display";
import { ReadingPane } from "./reading-pane";
import { StudyPanels } from "./study-panels";
import { StudyBar, StudyDrawer, StudyRail, type StudyTool, useStudyButtons } from "./study-tools";
import { useStudyDrawer } from "./use-study-drawer";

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

type Layout = {
  tool: StudyTool;
  collapsed: ExpanderSide | null;
  beforeNotes: ExpanderSide | null;
};

function toggleTool(view: Layout, tool: StudyTool): Layout {
  const { collapsed } = view;
  const width = collapsed === "left" ? "left" : null;
  if (collapsed !== "right" && tool === view.tool) {
    // 笔记临时覆盖练习，关闭后还原打开笔记前的视图。
    return {
      tool: "practice",
      collapsed: tool === "notes" ? view.beforeNotes : "right",
      beforeNotes: null,
    };
  }
  return { tool, collapsed: width, beforeNotes: tool === "notes" ? collapsed : null };
}

export default function ReaderPage() {
  // 输入草稿只更新练习面板。阅读区仅在换书、换节、换题或题库更新时需要新的上下文。
  const current = useStudyStore(
    useShallow((state) => {
      const material = currentMaterial(state);
      if (!material) {
        return;
      }
      const { id, book, quiz, selectedSectionIndex, practice } = material;
      return {
        id,
        book,
        quiz,
        selectedSectionIndex,
        pages: practice.pages,
        independent: practice.independent,
      };
    }),
  );
  const section = current?.book.sections[current.selectedSectionIndex];
  if (!current || !section) {
    return <Navigate to={libraryPath} replace />;
  }

  const question = current.quiz
    ? questionInProgress(
        current.quiz.questions,
        section.startLine,
        current.pages,
        current.independent,
      )
    : undefined;
  return <StudyWorkspace material={current} section={section} question={question} />;
}

type StudyProps = {
  material: Pick<LibraryMaterial, "id" | "book" | "selectedSectionIndex" | "quiz">;
  question: ReturnType<typeof questionInProgress>;
  section: LibraryMaterial["book"]["sections"][number];
};

function studyEntry(entry: unknown, id: number) {
  if (!entry || typeof entry !== "object") {
    return;
  }
  if ("notesFor" in entry && entry.notesFor === id) {
    return "notes";
  }
  if ("mistakesFor" in entry && entry.mistakesFor === id) {
    return "mistakes";
  }
  if ("practiceFor" in entry && entry.practiceFor === id) {
    return "practice";
  }
}

function StudyWorkspace({ material, section, question }: StudyProps) {
  const pdfDisplay = usePdfDisplay();
  const entry = studyEntry(useLocation().state, material.id);
  const [view, setView] = useState<Layout>({
    tool: entry === "notes" ? "notes" : "practice",
    collapsed: null,
    beforeNotes: null,
  });
  const [noteDraft, setNoteDraft] = useState<NoteRequest | null>(null);
  const notesRef = useRef<NotesHandle>(null);
  const rail = useStudyButtons();
  const buttons = useStudyButtons();
  const { bar, ...drawer } = useStudyDrawer(
    entry !== undefined,
    noteDraft ? undefined : rail[view.tool],
  );
  const resumePractice = useStudyStore((state) => state.resumePractice);
  const { collapsed } = view;
  const { reader, review, target, locateSource, pendingReturn } = useReadingNavigation({
    quiz: material.quiz,
    question,
    initialReview: entry === "mistakes",
    openPractice() {
      setView({
        tool: "practice",
        collapsed: collapsed === "left" ? "left" : null,
        beforeNotes: null,
      });
      return drawer.openForRetry();
    },
  });

  function showPanel(next: Layout) {
    if (next.tool === "practice" && next.collapsed !== "right") {
      resumePractice();
    }
    setView(next);
  }

  function closePanel() {
    rail[view.tool].current?.focus();
    showPanel(toggleTool(view, view.tool));
  }

  function closeNote() {
    if (!noteDraft) {
      return;
    }
    setNoteDraft(null);
    const { trigger, note } = noteDraft;
    trigger?.focus({ preventScroll: true });
    if (trigger === document.activeElement || notesRef.current?.focusEditor(note)) {
      return;
    }
    // 编辑期间切到窄屏，原列表可能已隐藏。
    buttons.notes.current?.focus({ preventScroll: true });
  }

  function handleEscape(event: KeyboardEvent) {
    if (
      event.key !== "Escape" ||
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      collapsed === "right"
    ) {
      return;
    }
    event.preventDefault();
    if (collapsed === "left") {
      setView({ ...view, collapsed: null });
      return;
    }
    closePanel();
  }

  function returnToText(note?: ReadingNote | "current") {
    if (note && note !== "current" && note.area) {
      pdfDisplay.revealArea();
    }
    if (collapsed === "left") {
      setView({ ...view, collapsed: null });
    }
    locateSource(note);
  }

  const panels = (
    <StudyPanels
      notesRef={notesRef}
      review={review}
      tool={view.tool}
      readerVisible={!drawer.active && collapsed !== "left"}
      onRead={drawer.active ? (note) => drawer.close(() => returnToText(note)) : returnToText}
      onEdit={setNoteDraft}
      onCloseNotes={drawer.active ? undefined : closePanel}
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
          onBlur={(event) => focusOnHide(event, rail[view.tool].current)}
          material={material}
          section={section}
          ref={reader}
          question={target}
          onLocate={() => returnToText()}
          returnNumber={pendingReturn}
          onReturn={review.retry}
          editingNote={Boolean(noteDraft)}
          onOpenNote={setNoteDraft}
        />
        <div className="motion-safe:ease-layout md-plus:flex absolute top-1/2 right-47/100 z-1 hidden translate-x-1/2 -translate-y-1/2 group-data-[collapsed=left]/panes:right-full group-data-[collapsed=left]/panes:-mr-5 group-data-[collapsed=right]/panes:right-5 motion-safe:transition-[right,margin-right] motion-safe:duration-210">
          <Expander
            onBlur={(event) => focusOnHide(event, buttons[view.tool].current)}
            className={collapsed ? restoreHandle : undefined}
            collapsed={collapsed}
            controls={{ left: "reading-pane", right: "study-panel" }}
            onCollapsedChange={(next) => showPanel({ ...view, collapsed: next })}
            onKeyDown={handleEscape}
          />
        </div>
        <StudyRail
          buttons={rail}
          alternate={buttons}
          active={collapsed === "right" ? null : view.tool}
          onSelect={(tool) => showPanel(toggleTool(view, tool))}
          onKeyDown={handleEscape}
        />
        {drawer.active ? (
          <StudyDrawer
            open={drawer.open}
            initialFocus={drawer.focusPrompt ? review.heading : undefined}
            onClose={() => drawer.close()}
            onClosed={() => drawer.finishClose(buttons[view.tool].current)}
            tool={view.tool}
            onSelect={(tool) => showPanel({ tool, collapsed: null, beforeNotes: null })}
          >
            {panels}
          </StudyDrawer>
        ) : (
          <aside
            id="study-panel"
            onBlur={(event) => focusOnHide(event, buttons[view.tool].current)}
            aria-label="学习面板"
            className="bg-practice-surface motion-safe:ease-layout md-plus:block absolute inset-y-3 right-0 hidden w-47/100 overflow-hidden rounded-xl group-data-[collapsed=left]/panes:w-full inert:invisible motion-safe:transition-[width] motion-safe:duration-210"
            inert={collapsed === "right"}
            onKeyDown={handleEscape}
          >
            {panels}
          </aside>
        )}
      </div>
      <StudyBar
        ref={bar}
        buttons={buttons}
        alternate={rail}
        active={drawer.active ? view.tool : null}
        onSelect={(tool, button) => {
          showPanel({ tool, collapsed: null, beforeNotes: null });
          drawer.openFrom(button);
        }}
      />
      {noteDraft ? (
        <NoteDialog material={material} request={noteDraft} onClose={closeNote} />
      ) : null}
    </main>
  );
}
