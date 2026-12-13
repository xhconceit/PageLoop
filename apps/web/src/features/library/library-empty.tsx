import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import openBook from "../../assets/illustrations/open-book.svg";
import { ImportDialog } from "../import/import-dialog";

export function LibraryEmpty() {
  return (
    <section
      aria-labelledby="library-empty-title"
      className="library-welcome min-h-0 flex-1 overflow-auto"
    >
      <img
        src={openBook}
        alt=""
        width={220}
        height={132}
        className="book-illustration h-auto max-w-full"
      />
      <div className="min-w-0">
        <h2 id="library-empty-title" className="font-display text-display">
          从一本教材开始
        </h2>

        <p className="text-muted-foreground leading-welcome mt-3 text-base">
          选择教材，可同时添加 JSON 题库。
        </p>

        <ImportDialog>
          <Button type="button" variant="ink" size="lg" className="mt-5 px-4">
            <Icon name="plus" />
            导入学习资料
          </Button>
        </ImportDialog>

        <p className="text-muted-foreground text-xxs leading-welcome mt-3 font-normal">
          教材支持文字版 PDF、DOCX、EPUB 和 TXT
        </p>
      </div>
    </section>
  );
}
