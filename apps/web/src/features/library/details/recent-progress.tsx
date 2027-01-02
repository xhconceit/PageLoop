import { Badge } from "@pageloop/ui/components/badge";
import { Button } from "@pageloop/ui/components/button";
import { type CatalogEntry, readingPosition } from "../catalog/catalog-entries";
import { MaterialLink } from "../material-link";

type RecentProgressProps = {
  entry: CatalogEntry;
  multiple: boolean;
};

export function RecentProgress({ entry, multiple }: RecentProgressProps) {
  const { material, book: info, progress: summary } = entry;
  const { id, quiz, noteCount } = material;
  return (
    <p className="text-muted-foreground col-span-full flex min-h-11.5 flex-wrap items-center gap-x-2 gap-y-1 text-xs font-normal tabular-nums sm:mt-2 sm:min-h-6">
      <span className="max-sm:w-full">
        {readingPosition(material, info)}
        {quiz ? (
          <>
            <span className="mx-2" aria-hidden="true">
              ·
            </span>
            已作答 {summary.completed} / {info.questionCount} 题
          </>
        ) : null}
      </span>
      {!multiple && quiz ? (
        <span>
          <span className="mr-2 hidden sm:inline" aria-hidden="true">
            ·
          </span>
          已掌握 {summary.mastered} / {info.questionCount} 题
        </span>
      ) : null}
      <span>
        <span className={!multiple && quiz ? "mr-2" : "mr-2 hidden sm:inline"} aria-hidden="true">
          ·
        </span>
        笔记 {noteCount} 条
      </span>
      {summary.mistakes > 0 ? (
        <Button asChild variant="link" size="xs" shape="pill" className="bg-accent-soft h-6 px-2">
          <MaterialLink materialId={id} entry={{ panel: "mistakes" }}>
            待订正 {summary.mistakes} 题
          </MaterialLink>
        </Button>
      ) : null}
      {summary.hasDraft ? <Badge variant="neutral">有作答草稿</Badge> : null}
    </p>
  );
}
