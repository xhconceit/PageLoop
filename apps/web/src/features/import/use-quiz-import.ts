import { useEffect, useRef, useState } from "react";
import { type LibraryMaterial, sameQuiz, useReaderStore } from "../reader/reader-store";
import { type ImportedQuiz, importErrorMessage, readQuiz } from "./prepare-import";

export function useQuizImport(material: LibraryMaterial, hasRecords: boolean) {
  const replaceQuiz = useReaderStore((state) => state.replaceQuiz);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState<ImportedQuiz | null>(null);
  const latestImport = useRef(0);

  useEffect(() => {
    return () => {
      latestImport.current++;
    };
  }, []);

  async function importQuiz(file: File) {
    const request = ++latestImport.current;
    setLoading(true);
    setError("");
    setPending(null);
    try {
      const nextQuiz = await readQuiz(file, material.book);
      if (request !== latestImport.current) {
        return;
      }
      if (!hasRecords) {
        replaceQuiz(nextQuiz, material.id);
      } else if (!sameQuiz(material.quiz, nextQuiz)) {
        setPending(nextQuiz);
      }
    } catch (cause) {
      if (request === latestImport.current) {
        setError(importErrorMessage(cause));
      }
    } finally {
      if (request === latestImport.current) {
        setLoading(false);
      }
    }
  }

  function confirmReplacement() {
    if (pending) {
      replaceQuiz(pending, material.id);
      setPending(null);
    }
  }

  return {
    importQuiz,
    loading,
    error,
    clearError: () => setError(""),
    pending,
    cancelReplacement: () => setPending(null),
    confirmReplacement,
  };
}
