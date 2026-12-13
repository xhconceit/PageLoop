import type { ImportedQuiz } from "../import/prepare-import";

export function QuizQuestionTable({ quiz }: { quiz: ImportedQuiz }) {
  return (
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
  );
}
