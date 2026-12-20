import type { QuizQuestion } from "@pageloop/quiz";
import type { PracticeAnswer } from "@pageloop/quiz/practice";
import type { ReactNode } from "react";

export type Advance = { resume: boolean; go: () => void };

export type AnswerProps<T extends QuizQuestion> = {
  question: T;
  answer: PracticeAnswer | undefined;
  advance: Advance | undefined;
  finished: boolean;
  read: ReactNode;
};
