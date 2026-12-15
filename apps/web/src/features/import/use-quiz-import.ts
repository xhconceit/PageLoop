import { useState } from "react";
import { type LibraryMaterial, sameQuiz, useReaderStore } from "../reader/reader-store";
import { type ImportedQuiz, importErrorMessage, readQuiz } from "./prepare-import";
import { useImportTask } from "./use-import-task";

type QuizImport =
  | { status: "idle" }
  | { status: "reading" }
  | { status: "error"; message: string }
  | { status: "confirm"; quiz: ImportedQuiz };

// 资料卡按教材 ID 挂载，切换教材时一并取消旧卡片的校验和待确认操作。
export function useQuizImport(
  material: Pick<LibraryMaterial, "id" | "book" | "quiz">,
  hasRecords: boolean,
) {
  const replaceQuiz = useReaderStore((store) => store.replaceQuiz);
  const [state, setState] = useState<QuizImport>({ status: "idle" });
  const task = useImportTask();

  async function importQuiz(file: File) {
    const signal = task.start();
    setState({ status: "reading" });
    try {
      const quiz = await readQuiz(file, material.book, signal);
      if (signal.aborted) {
        return;
      }
      if (!hasRecords) {
        replaceQuiz(quiz, material.id);
      } else if (!sameQuiz(material.quiz, quiz)) {
        setState({ status: "confirm", quiz });
        return;
      }
      setState({ status: "idle" });
    } catch (cause) {
      if (!signal.aborted) {
        setState({ status: "error", message: importErrorMessage(cause) });
      }
    }
  }

  function dismiss() {
    setState({ status: "idle" });
  }

  function confirmReplacement() {
    if (state.status === "confirm") {
      replaceQuiz(state.quiz, material.id);
      dismiss();
    }
  }

  return {
    importQuiz,
    loading: state.status === "reading",
    error: state.status === "error" ? state.message : "",
    pending: state.status === "confirm" ? state.quiz : null,
    dismiss,
    confirmReplacement,
  };
}
