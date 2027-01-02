import { useEffect, useEffectEvent, useState } from "react";
import { storageError } from "../data/persistence/save-queue";
import type { LibraryMaterial } from "../data/state/material";

export type MaterialLoaderOptions = {
  load: (signal: AbortSignal) => Promise<LibraryMaterial>;
  onLoaded: (material: LibraryMaterial) => void;
};

type LoadFailure = {
  load: MaterialLoaderOptions["load"];
  message: string;
};

export function useMaterialLoader({ load, onLoaded }: MaterialLoaderOptions) {
  const [failure, setFailure] = useState<LoadFailure | null>(null);
  const notifyLoaded = useEffectEvent(onLoaded);

  // 错误只属于发起该次读取的资料。换资料时立即清除，切回来也会重新读取。
  if (failure && failure.load !== load) {
    setFailure(null);
  }

  useEffect(() => {
    if (failure) {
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
          setFailure({ load, message: storageError(cause) });
        }
      },
    );
    return () => controller.abort();
  }, [load, failure]);

  return { error: failure?.message ?? null, retry: () => setFailure(null) };
}
