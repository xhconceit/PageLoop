import { useReaderStore } from "../reader/reader-store";
import { LibraryEmpty } from "./library-empty";

export function LibraryPage() {
  const hasBook = useReaderStore((state) => state.book !== null);

  return (
    <main className="flex h-full flex-col">
      {/* 页面标题 */}
      <div
        className={`library-container flex items-center justify-between border-b pt-5.5 pb-4 ${hasBook ? "border-transparent" : "border-control-border"}`}
      >
        <h1 className="font-display text-xxl">资料库</h1>
      </div>

      {/* 根据教材状态显示不同内容 */}
      {hasBook ? (
        <div className="min-h-0 flex-1 overflow-auto">
          <div className="library-container space-y-6 pb-8">
            <section className="bg-practice-surface border-control-border rounded-lg border p-8">
              <h2 className="font-display text-lg">最近学习</h2>
            </section>

            <section>
              <h2 className="font-display text-lg">当前教材配套文件</h2>
            </section>

            <section>
              <h2 className="font-display text-lg">全部资料</h2>
            </section>
          </div>
        </div>
      ) : (
        <LibraryEmpty />
      )}
    </main>
  );
}
