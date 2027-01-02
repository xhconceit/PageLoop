import { hasDraft } from "@pageloop/quiz/practice";
import type { ImportedQuiz, LibraryMaterial } from "../../data/state/material";
import { independentSummary } from "../../shared/materials/material-label";

export function describeReplacement(material: LibraryMaterial, next: ImportedQuiz) {
  const { quiz, practice } = material;
  const drafts = Object.values(practice.answers).filter(hasDraft).length;
  const assessed =
    quiz?.questions.filter((question) => {
      if ("answer" in question) {
        return false;
      }
      const answer = practice.answers[question.number];
      return answer?.result != null || answer?.history?.some((attempt) => attempt.result !== null);
    }).length ?? 0;

  return {
    previousFileName: quiz?.fileName,
    fileName: next.fileName,
    independent: independentSummary(next.questions)?.description,
    drafts,
    assessed,
  };
}

export type QuizReplacement = ReturnType<typeof describeReplacement>;
