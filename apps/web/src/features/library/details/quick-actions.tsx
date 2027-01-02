import { Button } from "@pageloop/ui/components/button";
import { MaterialLink } from "../material-link";

type QuickActionsProps = {
  materialId: number;
  label: string;
  question: number | undefined;
};

export function QuickActions({ materialId, label, question }: QuickActionsProps) {
  return (
    <fieldset aria-label="所选资料操作" className="flex min-w-0 flex-1 items-center gap-1 sm:gap-3">
      <strong className="mr-auto truncate text-sm" title={label}>
        {label}
      </strong>
      <Button asChild size="sm">
        <MaterialLink materialId={materialId}>打开</MaterialLink>
      </Button>
      {question !== undefined ? (
        <Button asChild size="sm" variant="secondary">
          <MaterialLink materialId={materialId} entry={{ panel: "practice", question }}>
            练习
          </MaterialLink>
        </Button>
      ) : null}
      <Button asChild size="sm" variant="link">
        <MaterialLink materialId={materialId} entry={{ panel: "notes" }}>
          笔记
        </MaterialLink>
      </Button>
    </fieldset>
  );
}
