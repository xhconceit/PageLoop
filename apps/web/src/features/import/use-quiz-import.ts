import { useEffect, useRef, useState } from "react";
import { useStorageState } from "../../data/persistence/persistence";
import {
  type ImportedQuiz,
  type LibraryItem,
  type LibraryMaterial,
  type QuizCandidate,
  sameQuiz,
} from "../../data/state/material";
import { useStudyStore } from "../../data/state/study-store";
import { readQuiz } from "../../shared/materials/read-quiz";
import { importErrorMessage } from "./prepare-import";
import { describeReplacement, type QuizReplacement } from "./quiz-replacement";
import { useImportTask } from "./use-import-task";

type QuizImport =
  | { status: "idle" }
  | { status: "reading" }
  | { status: "error"; message: string }
  | { status: "confirm"; summary: QuizReplacement };

function currentTarget(entry: LibraryItem) {
  const current = useStudyStore.getState().materials.find((item) => item.id === entry.id);
  if (
    current === entry ||
    (entry.book && current?.book === entry.book && current.quiz === entry.quiz)
  ) {
    return current;
  }
}

// 资料卡按教材 ID 挂载，切换教材时一并取消旧卡片的校验和待确认操作。
export function useQuizImport(id: number, hasRecords: boolean) {
  const replaceQuiz = useStudyStore((store) => store.replaceQuiz);
  const [state, setState] = useState<QuizImport>({ status: "idle" });
  const { start, cancel } = useImportTask();
  // 渲染只保留摘要。取消时立即断开完整教材和题库的引用，旧确认也随之失效。
  const replacement = useRef<{
    summary: QuizReplacement;
    entry: LibraryItem;
    target: LibraryMaterial;
    quiz: ImportedQuiz;
  } | null>(null);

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

  function commit(quiz: QuizCandidate, entry: LibraryItem, material: LibraryMaterial) {
    replaceQuiz(quiz, entry.book ? entry.id : { entry, material });
    dismiss();
  }

  function acceptQuiz(quiz: ImportedQuiz, entry: LibraryItem, source: LibraryMaterial) {
    const current = currentTarget(entry);
    if (!current) {
      dismiss();
      return;
    }
    const target = current.book ? current : source;
    if (hasRecords || target.practice.answers !== entry.practice.answers) {
      if (sameQuiz(target.quiz, quiz)) {
        dismiss();
        return;
      }
      const summary = describeReplacement(target, quiz);
      replacement.current = { summary, quiz, entry: current, target };
      setState({ status: "confirm", summary });
      return;
    }
    commit(quiz, current, target);
  }

  async function importQuiz(file: File) {
    const material = useStudyStore.getState().materials.find((item) => item.id === id);
    if (!material || useStorageState.getState().closing !== "idle") {
      cancel();
      return;
    }
    const signal = start();
    signal.addEventListener(
      "abort",
      () => {
        replacement.current = null;
      },
      { once: true },
    );
    setState({ status: "reading" });
    try {
      const source = material.book ? material : await material.preview(signal);
      signal.throwIfAborted();
      const quiz = await readQuiz(file, source.book, signal);
      if (!signal.aborted) {
        acceptQuiz(quiz, material, source);
      }
    } catch (cause) {
      if (signal.aborted) {
        return;
      }
      setState(
        currentTarget(material)
          ? { status: "error", message: importErrorMessage(cause) }
          : { status: "idle" },
      );
    }
  }

  function dismiss() {
    cancel();
    setState({ status: "idle" });
  }

  function confirmReplacement() {
    const pending = replacement.current;
    if (
      state.status !== "confirm" ||
      pending?.summary !== state.summary ||
      useStorageState.getState().closing !== "idle"
    ) {
      return;
    }
    const target = currentTarget(pending.entry);
    if (!target || target.practice.answers !== pending.target.practice.answers) {
      cancel();
      setState({ status: "error", message: "学习记录已更新，请重新选择题库。" });
      return;
    }
    commit({ previous: pending.target.quiz, next: pending.quiz }, target, pending.target);
  }

  return {
    importQuiz,
    loading: state.status === "reading",
    error: state.status === "error" ? state.message : "",
    pending: state.status === "confirm" ? state.summary : null,
    dismiss,
    confirmReplacement,
  };
}
