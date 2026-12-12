import { useEffect, useRef, useState } from "react";
import { useReaderStore } from "../reader/reader-store";
import { type ImportKind, importErrorMessage, readBook, readQuiz } from "./prepare-import";

// 资料库和阅读页共用的单文件导入，校验成功后直接更新当前资料。
export function useMaterialImport() {
  const current = useReaderStore((state) => state.materials[0]);
  const replaceBook = useReaderStore((state) => state.replaceBook);
  const replaceQuiz = useReaderStore((state) => state.replaceQuiz);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState<ImportKind | null>(null);
  const latestImport = useRef(0);

  useEffect(() => {
    return () => {
      latestImport.current++;
    };
  }, []);

  async function applyImport(file: File, kind: ImportKind, request: number) {
    if (kind === "book") {
      const nextBook = await readBook(file);
      if (request === latestImport.current) {
        replaceBook(nextBook, { fileName: file.name });
      }
    } else if (current) {
      const nextQuiz = await readQuiz(file, current.book);
      if (
        request === latestImport.current &&
        useReaderStore.getState().materials[0]?.id === current.id
      ) {
        replaceQuiz(nextQuiz);
      }
    }
  }

  async function importFile(file: File, kind: ImportKind) {
    const request = ++latestImport.current;
    setLoading(kind);
    setError("");
    try {
      await applyImport(file, kind, request);
    } catch (cause) {
      if (request === latestImport.current) {
        setError(importErrorMessage(cause));
      }
    } finally {
      if (request === latestImport.current) {
        setLoading(null);
      }
    }
  }

  return { importFile, loading, error };
}
