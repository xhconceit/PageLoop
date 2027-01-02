import { Icon } from "@pageloop/ui/components/icon";
import type { Ref } from "react";
import { sourceLabel } from "../../../data/state/selectors";
import { readingGutter } from "../../../shared/study/study-styles";
import type { PdfDisplay } from "../pdf/use-pdf-display";
import { DisplayMenu } from "./display-menu";
import { SectionDirectory, type SectionDirectoryProps } from "./section-directory";
import { SizeMenu } from "./size-menu";
import type { ReadingSize } from "./use-reading-size";

type ToolbarProps = SectionDirectoryProps & {
  pdfDisplay: PdfDisplay | undefined;
  size: ReadingSize;
  pdfTools: Ref<HTMLSpanElement>;
};

export function ReadingToolbar({
  material,
  size,
  pdfDisplay,
  pdfTools,
  onSectionStart,
}: ToolbarProps) {
  const { book, selectedSectionIndex: index } = material;
  const pdf = book.format === "PDF";
  const section = book.sections[index]?.title;
  const page = pdf ? sourceLabel(book, index) : null;
  const title = page && section && page !== section ? `${page} · ${section}` : section;
  return (
    <header
      className={`${readingGutter} border-control-border @container flex min-h-12.5 shrink-0 flex-wrap items-center gap-x-1 border-b`}
    >
      <Icon name="book" className="text-muted-foreground mr-1 @max-sm:hidden" />
      <span className="md-plus:text-md min-w-0 flex-1 truncate text-sm font-semibold" title={title}>
        {page && section && page !== section ? (
          <>
            <span className="@max-sm:hidden">{page} · </span>
            {section}
          </>
        ) : (
          section
        )}
      </span>
      {pdf ? <span ref={pdfTools} className="peer/tools contents" /> : null}
      {pdfDisplay ? <DisplayMenu display={pdfDisplay} /> : null}
      {pdfDisplay?.mode !== "fit" ? <SizeMenu size={size} /> : null}
      <SectionDirectory material={material} onSectionStart={onSectionStart} />
    </header>
  );
}
