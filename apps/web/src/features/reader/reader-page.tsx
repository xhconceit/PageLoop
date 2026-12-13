import { Expander, type ExpanderSide } from "@pageloop/ui/components/expander";
import { type KeyboardEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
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
import { StudyDrawer, StudyRail, type StudyTool } from "./study-tools";
import "./reader.css";

const desktopQuery = window.matchMedia("(min-width: 960px)");

function subscribeDesktop(update: () => void) {
  desktopQuery.addEventListener("change", update);
  return () => desktopQuery.removeEventListener("change", update);
}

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
  const desktop = useSyncExternalStore(subscribeDesktop, () => desktopQuery.matches);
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
  const [drawerOpen, setDrawerOpen] = useState(
    !desktop && (fromNotes || fromMistakes || fromPractice),
  );
  // 从资料库直达面板只在进入时打开抽屉，之后收窄窗口仍先显示教材。
  useEffect(() => {
    if (desktop) {
      setDrawerOpen(false);
    }
  }, [desktop]);
  const [noteDraft, setNoteDraft] = useState<NoteRequest | null>(null);
  const reader = useRef<ReadingHandle>(null);
  const rail = useRef<HTMLElement>(null);
  const visitNote = useReaderStore((state) => state.visitNote);
  const resumePractice = useReaderStore((state) => state.resumePractice);
  const jumpToQuestion = useReaderStore((state) => state.jumpToQuestion);
  const retryAnswer = useReaderStore((state) => state.retryAnswer);
  const collapsed = desktop ? view.collapsed : null;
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
      setDrawerOpen(!desktop);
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

  return (
    <main className="desktop:flex-row flex h-full min-h-0 flex-col overflow-hidden">
      <div
        className="study-panes group/panes desktop:ms-4 desktop:me-14.5 relative min-h-0 min-w-0 flex-1 xl:ms-5 2xl:ms-6"
        data-collapsed={collapsed}
      >
        {/* 收起时用 inert 隐藏对应栏，保留布局与滚动位置。 */}
        <ReadingPane
          material={material}
          section={section}
          concealed={collapsed === "left"}
          ref={reader}
          question={reviewing ?? question}
          onLocate={() => returnToText()}
          returnNumber={pendingReturn}
          onReturn={review.retry}
          editingNote={Boolean(noteDraft)}
          onOpenNote={setNoteDraft}
        />
        {desktop ? (
          <>
            <div className="motion-safe:ease-layout absolute top-1/2 right-(--panel-width) z-1 flex translate-x-1/2 -translate-y-1/2 group-data-[collapsed=left]/panes:right-full group-data-[collapsed=left]/panes:-mr-5 group-data-[collapsed=right]/panes:right-5 motion-safe:transition-[right,margin-right] motion-safe:duration-210">
              <Expander
                className="study-divider"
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
            <aside
              id="study-panel"
              aria-label="学习面板"
              className="bg-practice-surface motion-safe:ease-layout absolute inset-y-3 right-0 w-(--panel-width) overflow-hidden rounded-xl group-data-[collapsed=left]/panes:w-full inert:invisible motion-safe:transition-[width] motion-safe:duration-210"
              inert={collapsed === "right"}
              onKeyDown={handleEscape}
            >
              <StudyPanels
                review={review}
                material={material}
                tool={view.tool}
                readerVisible={collapsed !== "left"}
                onRead={returnToText}
                onEdit={setNoteDraft}
                onCloseNotes={closePanel}
              />
            </aside>
          </>
        ) : null}
      </div>
      {!desktop ? (
        <StudyDrawer
          open={drawerOpen}
          onOpenChange={setDrawerOpen}
          tool={view.tool}
          onSelect={(tool) => showPanel({ tool, collapsed: null, beforeNotes: null })}
          onRead={returnToText}
        >
          {(read) => (
            <StudyPanels
              review={review}
              material={material}
              tool={view.tool}
              readerVisible={false}
              onRead={read}
              onEdit={setNoteDraft}
            />
          )}
        </StudyDrawer>
      ) : null}
      {noteDraft ? (
        <NoteDialog material={material} request={noteDraft} onClose={() => setNoteDraft(null)} />
      ) : null}
    </main>
  );
}
