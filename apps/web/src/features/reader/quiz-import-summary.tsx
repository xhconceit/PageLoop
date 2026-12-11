import type { QuizQuestion } from "@pageloop/quiz";

export type ImportedQuiz = { fileName: string; questions: QuizQuestion[] };

export function QuizImportSummary({ quiz }: { quiz: ImportedQuiz }) {
  return (
    <section
      aria-label="已导入的题库"
      className="border-control-border mt-5 rounded-md border px-4 py-3"
    >
      <p role="status" className="text-sm wrap-anywhere">
        {quiz.fileName} · {quiz.questions.length} 道题均已匹配教材小节
      </p>
      <details className="mt-1">
        <summary className="text-brand-accent focus-visible:outline-brand-accent w-fit cursor-pointer text-xs focus-visible:outline-2">
          查看题目与小节
        </summary>
        <table aria-label="题目与教材小节" className="mt-3 w-full text-left text-sm">
          <thead className="text-muted-foreground text-xs">
            <tr>
              <th scope="col" className="pr-3 pb-2 whitespace-nowrap">
                题号
              </th>
              <th scope="col" className="pr-3 pb-2">
                题目
              </th>
              <th scope="col" className="pb-2">
                教材小节
              </th>
            </tr>
          </thead>
          <tbody>
            {quiz.questions.map((question) => (
              <tr key={question.number} className="border-control-border border-t align-top">
                <th scope="row" className="py-2 pr-3 font-normal">
                  {question.number}
                </th>
                <td className="py-2 pr-3 wrap-anywhere">{question.prompt}</td>
                <td className="py-2 wrap-anywhere">{question.section}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
