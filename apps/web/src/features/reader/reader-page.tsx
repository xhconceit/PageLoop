import { Banner } from "@pageloop/ui/components/banner";
import { useRef } from "react";
import { useMaterialImport } from "../import/use-material-import";
import { ImportButton } from "./local-import";
import { QuizImportSummary } from "./quiz-import-summary";
import { useReaderStore } from "./reader-store";

export function ReaderPage() {
  const current = useReaderStore((state) => state.materials[0]);
  const book = current?.book;
  const quiz = current?.quiz;
  const selected = current?.selectedSectionIndex ?? 0;
  const selectSection = useReaderStore((state) => state.selectSection);
  const { importFile, loading, error } = useMaterialImport();
  const sectionHeading = useRef<HTMLHeadingElement>(null);
  const section = book?.sections[selected];

  return (
    <div className="min-h-full">
      <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="min-w-0 text-3xl font-bold wrap-anywhere">{book?.title ?? "教材阅读"}</h1>
          <div className="flex flex-wrap gap-2">
            <ImportButton kind="book" onImport={importFile} />
            <ImportButton
              kind="quiz"
              disabled={!book || loading === "book"}
              onImport={importFile}
            />
          </div>
        </div>
        {!book ? (
          <p className="text-muted-foreground mt-3 text-sm">
            先导入 TXT 教材，再导入配套的 JSON 题库。
          </p>
        ) : null}
        {loading ? (
          <p role="status" className="text-muted-foreground mt-4 text-sm">
            {loading === "book" ? "正在读取教材…" : "正在核对题库…"}
          </p>
        ) : null}
        {error ? (
          <Banner variant="error" className="mt-4">
            <span className="wrap-anywhere whitespace-pre-wrap">{error}</span>
          </Banner>
        ) : null}
        {quiz ? <QuizImportSummary quiz={quiz} /> : null}
        {book && section ? (
          <div className="border-control-border mt-7 flex flex-col gap-8 border-t pt-6 md:flex-row md:gap-10">
            <nav
              aria-label="小节目录"
              className="max-h-64 overflow-y-auto md:sticky md:top-4 md:max-h-[calc(100dvh-2rem)] md:w-56 md:shrink-0 md:self-start"
            >
              <h2 className="text-muted-foreground mb-3 px-2 text-xs font-semibold">小节目录</h2>
              <ol className="space-y-1">
                {book.sections.map((item, index) => (
                  <li key={item.startLine}>
                    <button
                      type="button"
                      aria-current={index === selected ? "location" : undefined}
                      className="text-muted-foreground hover:bg-practice-surface aria-[current=location]:bg-accent-soft aria-[current=location]:text-brand-accent focus-visible:outline-brand-accent block w-full cursor-pointer rounded-sm px-2 py-2 text-left text-sm wrap-anywhere focus-visible:outline-2 focus-visible:-outline-offset-2 aria-[current=location]:font-semibold"
                      onClick={() => {
                        selectSection(index);
                        sectionHeading.current?.scrollIntoView({ block: "nearest" });
                      }}
                    >
                      {item.title}
                    </button>
                  </li>
                ))}
              </ol>
            </nav>
            <article aria-labelledby="section-title" className="max-w-reader min-w-0 flex-1">
              <h2
                ref={sectionHeading}
                id="section-title"
                className="mb-5 font-serif text-xl wrap-anywhere"
              >
                {section.title}
              </h2>
              <div className="font-serif text-base leading-loose wrap-anywhere whitespace-pre-wrap">
                {section.body}
              </div>
            </article>
          </div>
        ) : (
          <div className="border-control-border mt-7 border-t pt-6">
            <p className="text-muted-foreground text-sm">
              文件使用 UTF-8 编码。教材中每个小节的编号和标题独占一行，其后是该节正文。
            </p>
            <figure className="bg-practice-surface max-w-reader mt-6 rounded-lg p-6">
              <figcaption className="text-muted-foreground mb-4 text-xs">TXT 格式示例</figcaption>
              <pre className="font-serif text-base leading-loose whitespace-pre-wrap">
                {
                  "路由选择入门\n\n1.1 默认路由\n\n当目的地址没有匹配到更具体的路由时，路由器可以使用默认路由转发。"
                }
              </pre>
            </figure>
          </div>
        )}
      </main>
    </div>
  );
}
