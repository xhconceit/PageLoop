import { Button } from "@pageloop/ui/components/button";
import { useEffect, useEffectEvent, useState } from "react";
import { storageError } from "../data/persistence/save-queue";
import type { LibraryMaterial } from "../data/state/material";

type MaterialLoaderProps = {
  load: (signal: AbortSignal) => Promise<LibraryMaterial>;
  onLoaded: (material: LibraryMaterial) => void;
};

export function MaterialLoader({ load, onLoaded }: MaterialLoaderProps) {
  const [error, setError] = useState<string | null>(null);
  const notifyLoaded = useEffectEvent(onLoaded);

  useEffect(() => {
    if (error !== null) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    void load(signal).then(
      (material) => {
        if (!signal.aborted) {
          notifyLoaded(material);
        }
      },
      (cause: unknown) => {
        if (!signal.aborted) {
          setError(storageError(cause));
        }
      },
    );
    return () => controller.abort();
  }, [load, error]);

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
