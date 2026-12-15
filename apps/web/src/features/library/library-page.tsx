import { lazy, Suspense, useEffect, useRef } from "react";
import { useReaderStore } from "../reader/reader-store";
import { LibraryEmpty } from "./library-empty";

const MaterialCatalog = lazy(() => import("./material-catalog"));

function isLibraryShortcut(event: KeyboardEvent) {
  return (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey &&
    !event.defaultPrevented &&
    !event.isComposing &&
    event.keyCode !== 229 &&
    !document.querySelector('[role="dialog"], [role="combobox"][aria-expanded="true"]')
  );
}

function useLibraryControls() {
  const importButton = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onLibraryShortcut(event: KeyboardEvent) {
      if (!isLibraryShortcut(event)) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "o" && importButton.current) {
        event.preventDefault();
        if (!event.repeat) {
          importButton.current.click();
        }
      } else if (key === "f" && search.current) {
        event.preventDefault();
        search.current.focus();
        search.current.select();
      }
    }

    window.addEventListener("keydown", onLibraryShortcut);
    return () => window.removeEventListener("keydown", onLibraryShortcut);
  }, []);

  return { importButton, search };
}

export type LibraryControls = ReturnType<typeof useLibraryControls>;

export function LibraryPage() {
  const controls = useLibraryControls();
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
          <MaterialCatalog materials={materials} controls={controls} />
        </Suspense>
      ) : (
        <>
          <div className="md-plus:px-10 mx-auto w-full max-w-285 px-4">
            <h1 className="border-control-border font-display border-b pt-5.5 pb-4 text-3xl">
              资料库
            </h1>
          </div>
          <LibraryEmpty importButton={controls.importButton} />
        </>
      )}
    </main>
  );
}
