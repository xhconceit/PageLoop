import { useEffect, useRef, useState } from "react";
import { type LibraryMaterial, useReaderStore } from "../reader/reader-store";
import { importErrorMessage, readQuiz } from "./prepare-import";

export function useQuizImport(material: LibraryMaterial) {
  const replaceQuiz = useReaderStore((state) => state.replaceQuiz);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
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
    try {
      const nextQuiz = await readQuiz(file, material.book);
      if (
        request === latestImport.current &&
        useReaderStore.getState().materials[0]?.id === material.id
      ) {
        replaceQuiz(nextQuiz);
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

  return { importQuiz, loading, error };
}
