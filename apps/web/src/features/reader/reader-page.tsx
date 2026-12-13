import { useRef } from "react";
import { Navigate } from "react-router";
import { useReaderStore } from "./reader-store";

export function ReaderPage() {
  const current = useReaderStore((state) => state.materials[0]);
  const selectSection = useReaderStore((state) => state.selectSection);
  const sectionHeading = useRef<HTMLHeadingElement>(null);
  const section = current?.book.sections[current.selectedSectionIndex];

  if (!current || !section) {
    return <Navigate to="/" replace />;
  }

  const { book, selectedSectionIndex: selected } = current;
  return (
    <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
      <h1 className="text-3xl font-bold wrap-anywhere">{book.title}</h1>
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
    </main>
  );
}
