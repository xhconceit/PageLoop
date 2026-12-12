import { Button } from "@pageloop/ui/components/button";
import { Input } from "@pageloop/ui/components/input";
import { Progress } from "@pageloop/ui/components/progress";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { type LibraryMaterial, useReaderStore } from "../reader/reader-store";
import { BookCover } from "./book-cover";

function matches(material: LibraryMaterial, query: string) {
  const { materialName, book, bookFileName, quiz } = material;
  return [materialName, book.title, bookFileName, quiz?.fileName].some((name) =>
    name?.toLowerCase().includes(query),
  );
}

export function MaterialCatalog({ materials }: { materials: LibraryMaterial[] }) {
  const [search, setSearch] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const query = search.trim().toLowerCase();
  const visible = query ? materials.filter((item) => matches(item, query)) : materials;

  return (
    <section aria-labelledby="catalog-title">
      <div className="text-muted-foreground text-xxs mb-2 flex flex-wrap items-center gap-x-2.5 gap-y-2 font-normal">
        <h2 id="catalog-title" className="font-display text-section text-foreground">
          全部资料
        </h2>
        <span role="status">{visible.length} 本教材</span>
        <span className="ml-2">按最近打开排序</span>
        <Input
          ref={input}
          className="w-full sm:ml-auto sm:w-80"
          type="search"
          aria-label="搜索书名或题库"
          placeholder="搜索书名或题库…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      <div className="catalog-columns border-control-border text-muted-foreground text-xxs min-h-8 border-b">
        <span>教材名称</span>
        <span>题库进度</span>
        <span>阅读进度</span>
      </div>
      {visible.length ? (
        <ol>
          {visible.map((material) => (
            <li key={material.id}>
              <MaterialRow material={material} current={material === materials[0]} />
            </li>
          ))}
        </ol>
      ) : (
        <div className="text-muted-foreground py-8 text-center text-sm">
          <p>没有找到匹配的教材或题库</p>
          <Button
            type="button"
            variant="link"
            onClick={() => {
              setSearch("");
              input.current?.focus();
            }}
          >
            清空搜索
          </Button>
        </div>
      )}
    </section>
  );
}

function MaterialRow({ material, current }: { material: LibraryMaterial; current: boolean }) {
  const openMaterial = useReaderStore((state) => state.openMaterial);
  const { id, materialName, book, quiz, selectedSectionIndex } = material;

  return (
    <Link
      to="/reader"
      onClick={(event) => {
        if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
          openMaterial(id);
        }
      }}
      aria-current={current || undefined}
      className="catalog-columns border-control-border/70 hover:bg-practice-surface aria-current:bg-accent-soft dark:aria-current:bg-brand-accent/15 focus-visible:outline-brand-accent aria-current:before:bg-brand-accent relative min-h-14 rounded-xs border-b py-2 focus-visible:outline-2 focus-visible:-outline-offset-2 aria-current:border-transparent aria-current:before:absolute aria-current:before:inset-y-3 aria-current:before:left-0 aria-current:before:w-0.75 aria-current:before:rounded-xs"
    >
      <span className="flex min-w-0 items-center gap-1.5 sm:gap-3">
        <BookCover id={id} title={materialName} miniature />
        <span className="grid min-w-0 gap-px">
          <strong className="truncate text-sm leading-snug font-semibold" title={materialName}>
            {materialName}
          </strong>
          <span className="text-muted-foreground text-xxs truncate font-normal">
            {quiz
              ? `TXT + ${quiz.questions.length} 题配套题库`
              : `TXT 教材 · ${book.sections.length} 个小节`}
          </span>
        </span>
      </span>
      <span className="text-muted-foreground text-xs font-normal tabular-nums">
        {quiz ? `0 / ${quiz.questions.length} 题` : "未添加"}
      </span>
      <Progress
        size="sm"
        aria-label={`${materialName}阅读进度`}
        value={selectedSectionIndex + 1}
        max={book.sections.length}
      />
    </Link>
  );
}
