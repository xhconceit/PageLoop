import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import openBook from "../../assets/illustrations/open-book.svg";
import { ImportDialog } from "../import/import-dialog";

export function LibraryEmpty() {
  return (
    <section
      aria-labelledby="library-empty-title"
      className="max-xs-plus:grid-flow-row max-xs-plus:gap-y-5 max-xs-plus:px-6 max-xs-plus:py-4 grid min-h-0 flex-1 grid-flow-col place-content-center-safe items-center gap-x-8 overflow-auto px-7 pt-6.5 pb-14 lg:gap-x-12 xl:gap-x-16"
    >
      <img
        src={openBook}
        alt=""
        width={220}
        height={132}
        className="max-xs-plus:-ms-2.5 max-xs-plus:w-40 h-auto w-46.5 max-w-full lg:w-56 xl:w-66"
      />
      <div className="min-w-0">
        <h2 id="library-empty-title" className="font-display text-5xl">
          从一本教材开始
        </h2>

        <p className="text-muted-foreground text-md mt-3 leading-relaxed">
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
