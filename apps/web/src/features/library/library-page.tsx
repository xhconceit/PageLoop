import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { ImportDialog } from "../import/import-dialog";
import { useReaderStore } from "../reader/reader-store";
import { CurrentMaterial } from "./current-material";
import { LibraryEmpty } from "./library-empty";
import { MaterialCatalog } from "./material-catalog";

export function LibraryPage() {
  const materials = useReaderStore((state) => state.materials);
  const current = materials[0];

  return (
    <main className="flex h-full flex-col">
      <div
        className={`library-container flex shrink-0 items-center justify-between gap-3 border-b pt-5.5 pb-4 ${current ? "border-transparent" : "border-control-border"}`}
      >
        <h1 className="font-display text-xxl">资料库</h1>
        {current ? (
          <ImportDialog>
            <Button type="button" variant="secondary" className="h-9 px-3">
              <Icon name="plus" />
              导入学习资料
            </Button>
          </ImportDialog>
        ) : null}
      </div>

      {current ? (
        <div className="min-h-0 flex-1 overflow-auto">
          <div className="library-container space-y-6.25 pb-8">
            <CurrentMaterial key={current.id} material={current} />
            <MaterialCatalog materials={materials} />
          </div>
        </div>
      ) : (
        <LibraryEmpty />
      )}
    </main>
  );
}
