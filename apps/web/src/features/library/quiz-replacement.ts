import { hasDraft } from "../practice/practice-session";
import type { LibraryMaterial } from "../reader/reader-store";

export function replacementCounts(material: Pick<LibraryMaterial, "quiz" | "practice">) {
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

  return { drafts, assessed };
}
