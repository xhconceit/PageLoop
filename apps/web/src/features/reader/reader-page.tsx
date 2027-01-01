import { questionInProgress } from "@pageloop/quiz/practice";
import { Navigate } from "react-router";
import { useShallow } from "zustand/react/shallow";
import { libraryPath } from "../../router/paths";
import type { ReaderPanel } from "../../router/reader-navigation";
import { currentMaterial } from "../../state/selectors";
import { useStudyStore } from "../../state/study-store";
import { StudyWorkspace } from "./workspace/study-workspace";

export default function ReaderPage({ initialPanel }: { initialPanel: ReaderPanel | undefined }) {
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
  return (
    <StudyWorkspace
      material={current}
      section={section}
      question={question}
      initialPanel={initialPanel}
    />
  );
}
