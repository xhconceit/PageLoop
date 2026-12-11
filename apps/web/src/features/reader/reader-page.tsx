import { parseTextbook, type Textbook } from "@pageloop/reader";
import { Banner } from "@pageloop/ui/components/banner";
import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { useRef, useState } from "react";

async function readTextbook(file: File) {
  if (!/\.txt$/i.test(file.name)) {
    throw new Error("请选择扩展名为 .txt 的教材文件。");
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    throw new Error("无法读取教材，请确认文件为 UTF-8 编码的文本后重试。");
  }
  return parseTextbook(text, file.name.slice(0, -4) || "未命名教材");
}

export function ReaderPage() {
  const [book, setBook] = useState<Textbook | null>(null);
  const [selected, setSelected] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const sectionHeading = useRef<HTMLHeadingElement>(null);
  const latestImport = useRef(0);
  const section = book?.sections[selected];

  async function importBook(file: File) {
    const request = ++latestImport.current;
    setLoading(true);
    setError("");
    try {
      const nextBook = await readTextbook(file);
      if (request === latestImport.current) {
        setBook(nextBook);
        setSelected(0);
      }
    } catch (cause) {
      if (request === latestImport.current) {
        setError(cause instanceof Error ? cause.message : "导入失败，请重新选择教材。");
      }
    } finally {
      if (request === latestImport.current) {
        setLoading(false);
      }
    }
  }

  return (
    <div className="bg-background text-foreground min-h-screen font-sans">
      <header className="border-control-border border-b">
        <div className="mx-auto max-w-6xl px-5 py-4 sm:px-8">
          <span className="font-serif text-lg font-bold">PageLoop</span>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="min-w-0 text-3xl font-bold wrap-anywhere">{book?.title ?? "教材阅读"}</h1>
          <input
            ref={picker}
            type="file"
            accept=".txt,text/plain"
            aria-label="导入教材 TXT"
            hidden
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) {
                void importBook(file);
              }
            }}
          />
          <Button type="button" variant="ink" onClick={() => picker.current?.click()}>
            <Icon name="upload" />
            导入教材 TXT
          </Button>
        </div>
        {loading ? (
          <p role="status" className="text-muted-foreground mt-4 text-sm">
            正在读取教材…
          </p>
        ) : null}
        {error ? (
          <Banner variant="error" className="mt-4">
            {error}
          </Banner>
        ) : null}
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
                        setSelected(index);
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
              选择本地 UTF-8 编码的 TXT 教材。每个小节的编号和标题独占一行，其后是该节正文。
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
