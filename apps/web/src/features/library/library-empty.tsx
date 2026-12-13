import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import openBook from "../../assets/illustrations/open-book.svg";
import { ImportDialog } from "../import/import-dialog";

export function LibraryEmpty() {
  return (
    <section
      aria-labelledby="library-empty-title"
      className="welcome-stacked:grid-cols-(--welcome-column) welcome-stacked:gap-y-5 welcome-stacked:px-6 welcome-stacked:py-(--welcome-inset) grid min-h-0 flex-1 grid-cols-(--welcome-columns) place-content-center-safe items-center gap-x-(--welcome-gap) overflow-auto px-7 pt-6.5 pb-(--welcome-bottom)"
    >
      <img
        src={openBook}
        alt=""
        width={220}
        height={132}
        className="welcome-stacked:-ms-2.5 welcome-stacked:w-40 h-auto w-(--illustration-width) max-w-full"
      />
      <div className="min-w-0">
        <h2 id="library-empty-title" className="font-display text-5xl">
          从一本教材开始
        </h2>

        <p className="text-muted-foreground mt-3 text-base leading-relaxed">
          选择教材，可同时添加 JSON 题库。
        </p>

        <ImportDialog>
          <Button type="button" variant="ink" size="lg" className="mt-5 px-4">
            <Icon name="plus" />
            导入学习资料
          </Button>
        </ImportDialog>

        <p className="text-muted-foreground text-xxs mt-3 leading-relaxed font-normal">
          教材支持文字版 PDF、DOCX、EPUB 和 TXT
        </p>
      </div>
    </section>
  );
}
