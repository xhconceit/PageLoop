import { questionInProgress } from "@pageloop/quiz/practice";
import { Navigate } from "react-router";
import { useShallow } from "zustand/react/shallow";
import { ErrorBoundary } from "../components/error-boundary";
import { ErrorPage } from "../components/error-page";
import { MaterialLoader } from "../components/material-loader";
import { paths } from "../config/paths";
import { currentMaterial } from "../data/state/selectors";
import { useStudyStore } from "../data/state/study-store";
import { useReadingSession } from "../features/reader/use-reading-session";
import { StudyWorkspace } from "../features/reader/workspace/study-workspace";
import type { ReaderPanel } from "../shared/study/reader-entry";

export function ReaderPage() {
  const { materialId, target, initialPanel } = useReadingSession();

  if (target.status === "missing") {
    return <Navigate to={paths.library.getHref()} replace />;
  }
  if (target.status === "unopened") {
    const entry = target.material;
    return (
      <MaterialLoader
        key={materialId}
        load={entry.load}
        onLoaded={(material) => useStudyStore.getState().attachMaterial(entry, material)}
      />
    );
  }
  if (target.status === "opening") {
    return null;
  }

  // 重试只重建阅读内容，避免再次执行入口指定的跳题。
  return (
    <ErrorBoundary
      key={materialId}
      fallback={({ retry, retryRef }) => (
        <ErrorPage
          title="暂时无法显示阅读页"
          onRetry={retry}
          retryRef={retryRef}
          className="min-h-full"
        />
      )}
    >
      <ReaderContent initialPanel={initialPanel} />
    </ErrorBoundary>
  );
}

function ReaderContent({ initialPanel }: { initialPanel: ReaderPanel | undefined }) {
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
    return <Navigate to={paths.library.getHref()} replace />;
  }

  const question = current.quiz
    ? questionInProgress(
        current.quiz.questions,
        section.startLine,
        current.pages,
        current.independent,
      )
    : undefined;
  return (
    <StudyWorkspace
      material={current}
      section={section}
      question={question}
      initialPanel={initialPanel}
    />
  );
}
