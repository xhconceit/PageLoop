import { Expander, type ExpanderSide } from "@pageloop/ui/components/expander";
import { cn } from "@pageloop/ui/lib/utils";
import { type KeyboardEvent, useRef, useState } from "react";
import { Navigate, useLocation } from "react-router";
import { NoteDialog, type NoteRequest } from "../notes/note-dialog";
import type { ReviewControls, ReviewPage } from "../practice/mistake-review";
import type { PracticeAnswer } from "../practice/practice-session";
import {
  activeQuestion,
  type LibraryMaterial,
  type ReadingNote,
  useReaderStore,
} from "./reader-store";
import { type ReadingHandle, ReadingPane } from "./reading-pane";
import { StudyPanels } from "./study-panels";
import { StudyBar, StudyDrawer, StudyRail, type StudyTool, useStudyDrawer } from "./study-tools";
import "./reader.css";

// 全宽时保留完整点击区域。支持悬停的设备在鼠标移开且没有键盘焦点时只显示小轮廓。
const restoreHandle = cn(
  "[&_button]:after:-inset-1.25",
  "before:border-control-border before:bg-control before:absolute before:inset-2.75 before:hidden before:rounded-full before:border before:shadow-xs",
  "[@media(hover)]:[&:not(:hover,:has(:focus-visible))]:before:block",
  "[@media(hover)]:[&:not(:hover,:has(:focus-visible))]:border-transparent",
  "[@media(hover)]:[&:not(:hover,:has(:focus-visible))]:bg-transparent",
  "[@media(hover)]:[&:not(:hover,:has(:focus-visible))]:shadow-none",
  "[@media(hover)]:[&:not(:hover,:has(:focus-visible))_button]:bg-transparent",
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
  const current = useReaderStore((state) => state.materials[0]);
  const section = current?.book.sections[current.selectedSectionIndex];
  if (!current || !section) {
    return <Navigate to="/" replace />;
  }

  return <StudyWorkspace key={current.id} material={current} section={section} />;
}

type StudyProps = {
  material: LibraryMaterial;
  section: LibraryMaterial["book"]["sections"][number];
};

function StudyWorkspace({ material, section }: StudyProps) {
  const { state: entry } = useLocation();
  const fromNotes = entry?.notesFor === material.id;
  const fromMistakes = entry?.mistakesFor === material.id;
  const fromPractice = entry?.practiceFor === material.id;
  const [reviewPage, setReviewPage] = useState<ReviewPage>(fromMistakes ? "list" : null);
  const [source, setSource] = useState<{ number: number; answer: PracticeAnswer } | null>(null);
  const [view, setView] = useState<Layout>({
    tool: fromNotes ? "notes" : "practice",
    collapsed: null,
    beforeNotes: null,
  });
  const drawer = useStudyDrawer(fromNotes || fromMistakes || fromPractice);
  const [noteDraft, setNoteDraft] = useState<NoteRequest | null>(null);
  const reader = useRef<ReadingHandle>(null);
  const rail = useRef<HTMLElement>(null);
  const visitNote = useReaderStore((state) => state.visitNote);
  const resumePractice = useReaderStore((state) => state.resumePractice);
  const jumpToQuestion = useReaderStore((state) => state.jumpToQuestion);
  const retryAnswer = useReaderStore((state) => state.retryAnswer);
  const { collapsed } = view;
  const question = activeQuestion(material);
  const reviewing = reviewPage === "list" ? null : reviewPage;
  const review: ReviewControls = {
    page: reviewPage,
    show(page) {
      setReviewPage(page);
      setSource(null);
      requestAnimationFrame(() => {
        const heading = document.getElementById(page ? "review-heading" : "practice-prompt");
        heading?.focus({ preventScroll: true });
      });
    },
    retry(number) {
      jumpToQuestion(number);
      retryAnswer(number);
      setView({
        tool: "practice",
        collapsed: collapsed === "left" ? "left" : null,
        beforeNotes: null,
      });
      drawer.requestOpen();
      review.show(null);
    },
  };

  function showPanel(next: Layout) {
    if (next.tool === "practice" && next.collapsed !== "right") {
      resumePractice();
    }
    setView(next);
  }

  function closePanel() {
    rail.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus();
    showPanel(toggleTool(view, view.tool));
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
    if (collapsed === "left") {
      setView({ ...view, collapsed: null });
    }
    if (note === "current") {
      requestAnimationFrame(() => reader.current?.focus());
      return;
    }
    if (note) {
      visitNote(note);
      requestAnimationFrame(() => reader.current?.locate(note.range));
      return;
    }
    const target = reviewing ?? question;
    if (target) {
      if (reviewing) {
        jumpToQuestion(target.number);
      }
      const answer = material.practice.answers[target.number];
      setSource(answer?.result === "incorrect" ? { number: target.number, answer } : null);
      requestAnimationFrame(() => reader.current?.locateQuestion(target));
    }
  }

  // 翻阅其他小节时保留返回入口。原题开始重答或改评后，上次回看的入口随之失效。
  const pendingReturn =
    source && material.practice.answers[source.number] === source.answer ? source.number : null;

  const panels = (
    <StudyPanels
      review={review}
      material={material}
      tool={view.tool}
      readerVisible={!drawer.active && collapsed !== "left"}
      onRead={drawer.active ? (note) => drawer.close(() => returnToText(note)) : returnToText}
      onEdit={setNoteDraft}
      onCloseNotes={drawer.active ? undefined : closePanel}
    />
  );

  return (
    <main className="md-plus:flex-row flex h-full min-h-0 flex-col overflow-hidden">
      <div
        className="study-panes group/panes md-plus:ms-4 md-plus:me-14.5 relative min-h-0 min-w-0 flex-1 xl:ms-5 2xl:ms-6"
        data-collapsed={collapsed}
      >
        <ReadingPane
          material={material}
          section={section}
          ref={reader}
          question={reviewing ?? question}
          onLocate={() => returnToText()}
          returnNumber={pendingReturn}
          onReturn={review.retry}
          editingNote={Boolean(noteDraft)}
          onOpenNote={setNoteDraft}
        />
        <div className="motion-safe:ease-layout md-plus:flex absolute top-1/2 right-(--panel-width) z-1 hidden translate-x-1/2 -translate-y-1/2 group-data-[collapsed=left]/panes:right-full group-data-[collapsed=left]/panes:-mr-5 group-data-[collapsed=right]/panes:right-5 motion-safe:transition-[right,margin-right] motion-safe:duration-210">
          <Expander
            className={collapsed ? restoreHandle : undefined}
            collapsed={collapsed}
            controls={{ left: "reading-pane", right: "study-panel" }}
            onCollapsedChange={(next) => showPanel({ ...view, collapsed: next })}
            onKeyDown={handleEscape}
          />
        </div>
        <StudyRail
          ref={rail}
          active={collapsed === "right" ? null : view.tool}
          onSelect={(tool) => showPanel(toggleTool(view, tool))}
          onKeyDown={handleEscape}
        />
        {drawer.active ? (
          <StudyDrawer
            open={drawer.open}
            onClose={() => drawer.close()}
            onClosed={drawer.finishClose}
            tool={view.tool}
            onSelect={(tool) => showPanel({ tool, collapsed: null, beforeNotes: null })}
          >
            {panels}
          </StudyDrawer>
        ) : (
          <aside
            id="study-panel"
            aria-label="学习面板"
            className="bg-practice-surface motion-safe:ease-layout md-plus:block absolute inset-y-3 right-0 hidden w-(--panel-width) overflow-hidden rounded-xl group-data-[collapsed=left]/panes:w-full inert:invisible motion-safe:transition-[width] motion-safe:duration-210"
            inert={collapsed === "right"}
            onKeyDown={handleEscape}
          >
            {panels}
          </aside>
        )}
      </div>
      <StudyBar
        ref={drawer.bar}
        active={drawer.active ? view.tool : null}
        onSelect={(tool, button) => {
          showPanel({ tool, collapsed: null, beforeNotes: null });
          drawer.openFrom(button);
        }}
      />
      {noteDraft ? (
        <NoteDialog material={material} request={noteDraft} onClose={() => setNoteDraft(null)} />
      ) : null}
    </main>
  );
}
