import {
  BackupFailure,
  type BackupSummary,
  type Library,
  type LibraryStorage,
  type RecoveryReview,
  type RestorePreview,
} from "@pageloop/storage";
import { validateBackupContents } from "../reader/backup-validation";

type TrialPreview = BackupSummary | RestorePreview | RecoveryReview;

export function matchesPreview<T extends object>(preview: T, result: T) {
  return Object.entries(preview).every(([key, value]) => Reflect.get(result, key) === value);
}

function checkTrial(library: Library, preview: TrialPreview) {
  const restoring = "generation" in preview;
  if (
    library.generation !== (restoring ? preview.generation : preview.sourceGeneration) ||
    library.revision !== (restoring ? preview.revision : preview.sourceRevision) ||
    (restoring && library.nextMaterialId !== preview.nextMaterialId) ||
    library.materials.length !== preview.materialCount
  ) {
    throw new BackupFailure("INVALID");
  }
  const objects = new Set<string>();
  for (const { id, book, quiz } of library.materials) {
    // 目标的下一编号可能更大，不能据此放过来源已越界的编号。
    if (restoring && id >= preview.sourceNextMaterialId) {
      throw new BackupFailure("INVALID");
    }
    objects.add(book.digest);
    if (quiz) {
      objects.add(quiz.digest);
    }
  }
  if (objects.size !== preview.objectCount) {
    throw new BackupFailure("INVALID");
  }
}

// 导出按快照版本核对，恢复预检按重建后的新代号和版本核对。两条路径都从独立库试读。
export async function validateTrial(
  source: Pick<LibraryStorage, "load" | "readAsset">,
  preview: TrialPreview,
  signal: AbortSignal,
) {
  await validateBackupContents(
    {
      async load() {
        const library = await source.load();
        checkTrial(library, preview);
        return library;
      },
      readAsset: source.readAsset,
    },
    signal,
  );
}
