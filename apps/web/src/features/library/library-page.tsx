import { lazy, Suspense, useEffect } from "react";
import { useReaderStore } from "../reader/reader-store";
import { LibraryEmpty } from "./library-empty";

const MaterialCatalog = lazy(() => import("./material-catalog"));

function onLibraryShortcut(event: KeyboardEvent) {
  if (
    !(event.ctrlKey || event.metaKey) ||
    event.altKey ||
    event.shiftKey ||
    event.defaultPrevented ||
    event.isComposing ||
    document.querySelector('[role="dialog"], [role="combobox"][aria-expanded="true"]')
  ) {
    return;
  }
  const key = event.key.toLowerCase();
  if (key === "o") {
    event.preventDefault();
    if (!event.repeat) {
      document.getElementById("library-import")?.click();
    }
  } else if (key === "f") {
    const field = document.getElementById("catalog-search");
    if (field instanceof HTMLInputElement) {
      event.preventDefault();
      field.focus();
      field.select();
    }
  }
}

export function LibraryPage() {
  useEffect(() => {
    window.addEventListener("keydown", onLibraryShortcut);
    return () => window.removeEventListener("keydown", onLibraryShortcut);
  }, []);
  const materials = useReaderStore((state) => state.materials);

  return (
    <main className="@container flex h-full flex-col">
      {materials.length ? (
        <Suspense
          fallback={
            <p role="status" className="md-plus:px-10 mx-auto w-full max-w-285 px-4 py-5 text-sm">
              正在加载资料库…
            </p>
          }
        >
          <MaterialCatalog materials={materials} />
        </Suspense>
      ) : (
        <>
          <div className="md-plus:px-10 mx-auto w-full max-w-285 px-4">
            <h1 className="border-control-border font-display border-b pt-5.5 pb-4 text-3xl">
              资料库
            </h1>
          </div>
          <LibraryEmpty />
        </>
      )}
    </main>
  );
}
