import { type QuizQuestion, questionTypeLabel } from "@pageloop/quiz";
import type { ImportedQuiz } from "../../../data/state/material";

function sourceLabel(question: QuizQuestion, isPdf: boolean) {
  if (question.sectionStartLine === null) {
    return "独立练习";
  }
  const page = isPdf ? `第 ${question.sectionStartLine} 页` : null;
  return page !== question.section ? page : null;
}

type TableProps = { quiz: ImportedQuiz; isPdf: boolean; location: string };

export function QuizQuestionTable({ quiz, isPdf, location }: TableProps) {
  return (
    <table aria-label={`题目与${location}`} className="mt-3 w-full text-left text-sm">
      <thead className="bg-background text-muted-foreground border-control-border sticky top-0 border-b text-xs">
        <tr>
          <th scope="col" className="pr-3 pb-2 whitespace-nowrap">
            题号
          </th>
          <th scope="col" className="pr-3 pb-2">
            题目
          </th>
          <th scope="col" className="w-3/10 pb-2">
            {location}
          </th>
        </tr>
      </thead>
      <tbody>
        {quiz.questions.map((question) => {
          const source = sourceLabel(question, isPdf);
          return (
            <tr key={question.number} className="border-control-border border-t align-top">
              <th scope="row" className="py-2 pr-3 font-normal">
                {question.number}
              </th>
              <td className="py-2 pr-3 wrap-anywhere">
                <span className="text-muted-foreground mb-0.5 block text-xs">
                  {questionTypeLabel(question)}
                </span>
                <span>{question.prompt}</span>
              </td>
              <td className="py-2 wrap-anywhere">
                {source ? (
                  <span className="text-muted-foreground text-xxs mb-0.5 block">{source}</span>
                ) : null}
                {question.section}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
