import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { useMemo } from "react";
import { useNavigate } from "react-router";
import { readingTarget } from "../../shared/study/reader-entry";
import { ImportDialog } from "../import/import-dialog";
import type { CatalogEntry } from "./catalog/catalog-entries";
import { CatalogList } from "./catalog/catalog-list";
import { useCatalogView } from "./catalog/use-catalog-view";
import { CurrentMaterial } from "./details/current-material";
import { QuickActions } from "./details/quick-actions";
import { practiceTarget } from "./practice-target";
import type { LibraryControls } from "./use-library-controls";

type HeaderProps = {
  compact: CatalogEntry | undefined;
  target: ReturnType<typeof practiceTarget>;
  importButton: LibraryControls["importButton"];
};

function CatalogHeader({ compact, target, importButton }: HeaderProps) {
  return (
    <div className="md-plus:px-10 mx-auto flex w-full max-w-285 shrink-0 items-center justify-between gap-3 border-b border-transparent px-4 pt-5.5 pb-4">
      <h1 className={compact ? "sr-only" : "font-display text-3xl"}>资料库</h1>
      {compact ? (
        <QuickActions
          materialId={compact.material.id}
          label={compact.label}
          question={target?.number}
        />
      ) : null}
      <ImportDialog>
        <Button
          ref={importButton}
          type="button"
          variant="secondary"
          className={compact ? "h-9 px-2 sm:px-3" : "h-9 px-3"}
        >
          <Icon name="plus" />
          <span className={compact ? "max-sm:sr-only" : undefined}>导入学习资料</span>
        </Button>
      </ImportDialog>
    </div>
  );
}

type CatalogProps = {
  entries: CatalogEntry[];
  controls: LibraryControls;
};

export default function MaterialCatalog({ entries, controls }: CatalogProps) {
  const navigate = useNavigate();
  const view = useCatalogView(entries, controls);
  const { selected, compact, scroll, watchCard } = view;
  const multiple = entries.length > 1;
  const target = useMemo(() => selected && practiceTarget(selected), [selected]);

  function resume(entry: CatalogEntry) {
    const { material, progress } = entry;
    let pending: ReturnType<typeof practiceTarget>;
    if (progress.hasDraft || progress.mistakes) {
      pending = entry === selected ? target : practiceTarget(entry);
    }
    const { to, state } = readingTarget(
      material.id,
      pending && { panel: "practice", question: pending.number },
    );
    void navigate(to, { state });
  }

  return (
    <>
      <CatalogHeader
        compact={compact ? selected : undefined}
        target={target}
        importButton={controls.importButton}
      />
      <div ref={scroll} className="min-h-0 flex-1 overflow-auto">
        <div className="md-plus:px-10 mx-auto w-full max-w-285 space-y-6.25 px-4 pb-8">
          {selected ? (
            <CurrentMaterial
              ref={watchCard}
              openLink={view.openLink}
              onUnavailable={view.focusAfterRemoval}
              key={selected.material.id}
              entry={selected}
              target={target}
              recent={selected === entries[0]}
              multiple={multiple}
            />
          ) : null}
          {multiple ? (
            <CatalogList
              {...view.list}
              selected={selected}
              total={entries.length}
              onOpen={resume}
            />
          ) : null}
        </div>
      </div>
    </>
  );
}
