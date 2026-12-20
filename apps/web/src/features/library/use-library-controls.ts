import { useEffect, useRef } from "react";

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

export function useLibraryControls() {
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
