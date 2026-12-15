import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import type { Ref } from "react";
import openBook from "../../assets/illustrations/open-book.svg";
import { ImportDialog } from "../import/import-dialog";

export function LibraryEmpty({ importButton }: { importButton: Ref<HTMLButtonElement> }) {
  return (
    <section
      aria-labelledby="library-empty-title"
      className="grid min-h-0 flex-1 place-content-center-safe items-center gap-x-8 gap-y-5 overflow-auto px-6 py-4 lg:gap-x-12 xl:gap-x-16 @lg:grid-flow-col @lg:px-7 @lg:pt-6.5 @lg:pb-14"
    >
      <img
        src={openBook}
        alt=""
        width={220}
        height={132}
        className="h-auto w-46.5 max-w-full lg:w-56 xl:w-66 @max-xl:w-40 @max-lg:-ms-2.5"
      />
      <div className="min-w-0">
        <h2 id="library-empty-title" className="font-display text-5xl">
          从一本教材开始
        </h2>

        <p className="text-muted-foreground text-md mt-3 leading-relaxed">
          选择教材，可同时添加 JSON 题库。
        </p>

        <ImportDialog>
          <Button ref={importButton} type="button" variant="ink" size="lg" className="mt-5 px-4">
            <Icon name="plus" />
            导入学习资料
          </Button>
        </ImportDialog>

        <p className="text-muted-foreground text-xxs mt-3 leading-relaxed font-normal">
          教材支持 PDF（含扫描版）、DOCX、EPUB 和 TXT
        </p>
      </div>
    </section>
  );
}
