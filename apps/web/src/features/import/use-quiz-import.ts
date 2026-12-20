import { useEffect, useState } from "react";
import { readQuiz } from "../../materials/read-quiz";
import { persistence, useStorageState } from "../../persistence/persistence";
import { type ImportedQuiz, type LibraryMaterial, quizChange } from "../../state/material";
import { useStudyStore } from "../../state/study-store";
import { importErrorMessage } from "./prepare-import";
import { useImportTask } from "./use-import-task";

type QuizTarget = Pick<LibraryMaterial, "id" | "book" | "quiz" | "practice">;

type QuizImport =
  | { status: "idle" }
  | { status: "reading" }
  | { status: "error"; message: string }
  | { status: "confirm"; quiz: ImportedQuiz; target: QuizTarget };

function currentTarget(target: QuizTarget) {
  const current = useStudyStore.getState().materials.find((item) => item.id === target.id);
  if (current?.book === target.book && current.quiz === target.quiz) {
    return current;
  }
}

// 资料卡按教材 ID 挂载，切换教材时一并取消旧卡片的校验和待确认操作。
export function useQuizImport(material: QuizTarget, hasRecords: boolean) {
  const replaceQuiz = useStudyStore((store) => store.replaceQuiz);
  const [state, setState] = useState<QuizImport>({ status: "idle" });
  const { start, cancel } = useImportTask();

  // 在退出开始时同步取消，避免保存队列排空后还有文件读取回调提交变更。
  useEffect(
    () =>
      useStorageState.subscribe(({ closing }, previous) => {
        if (closing !== "idle" && previous.closing === "idle") {
          cancel();
          setState({ status: "idle" });
        }
      }),
    [cancel],
  );

  function acceptQuiz(quiz: ImportedQuiz) {
    const target = currentTarget(material);
    if (!target) {
      dismiss();
      return;
    }
    if (
      (hasRecords || target.practice.answers !== material.practice.answers) &&
      quizChange(target.quiz, quiz) === "replace"
    ) {
      setState({ status: "confirm", quiz, target });
      return;
    }
    replaceQuiz(quiz, target.id);
    dismiss();
  }

  async function importQuiz(file: File) {
    const signal = start();
    const finish = persistence.beginQuizImport(signal);
    if (!finish) {
      cancel();
      return;
    }
    setState({ status: "reading" });
    try {
      const quiz = await readQuiz(file, material.book, signal);
      if (!signal.aborted) {
        acceptQuiz(quiz);
      }
    } catch (cause) {
      if (!signal.aborted) {
        setState(
          currentTarget(material)
            ? { status: "error", message: importErrorMessage(cause) }
            : { status: "idle" },
        );
      }
    } finally {
      finish();
    }
  }

  function dismiss() {
    setState({ status: "idle" });
  }

  function confirmReplacement() {
    if (state.status !== "confirm" || useStorageState.getState().closing !== "idle") {
      return;
    }
    const target = currentTarget(state.target);
    if (!target || target.practice.answers !== state.target.practice.answers) {
      setState({ status: "error", message: "学习记录已更新，请重新选择题库。" });
      return;
    }
    replaceQuiz(state.quiz, target.id);
    dismiss();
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
