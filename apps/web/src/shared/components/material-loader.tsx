import { Button } from "@pageloop/ui/components/button";
import { type ReactNode, useEffect, useState } from "react";
import { storageError } from "../../data/persistence/save-queue";
import type { ImportedQuiz, UnopenedMaterial } from "../../data/state/material";
import { useStudyStore } from "../../data/state/study-store";

export function MaterialLoader({
  entry,
  children,
}: {
  entry: UnopenedMaterial;
  children?: (quiz: ImportedQuiz) => ReactNode;
}) {
  const preview = children !== undefined;
  const [quiz, setQuiz] = useState<ImportedQuiz | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (error !== null) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const request = preview ? entry.preview(signal) : entry.load();
    void request.then(
      (material) => {
        if (signal.aborted) {
          return;
        }
        if (preview) {
          setQuiz(material.quiz);
        } else {
          useStudyStore.getState().attachMaterial(entry, material);
        }
      },
      (cause: unknown) => {
        if (!signal.aborted) {
          setError(storageError(cause));
        }
      },
    );
    return () => controller.abort();
  }, [entry, error, preview]);

  if (children && quiz) {
    return children(quiz);
  }
  if (error !== null) {
    return (
      <div className="grid justify-items-start gap-4 p-6 text-sm">
        <p role="alert">无法打开这份资料。{error}</p>
        <Button type="button" onClick={() => setError(null)}>
          重新读取
        </Button>
      </div>
    );
  }
  return (
    <p role="status" className="p-6 text-sm">
      正在读取学习资料…
    </p>
  );
}
