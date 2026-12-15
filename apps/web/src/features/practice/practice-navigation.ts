import type { QuizQuestion } from "@pageloop/quiz";
import type { Textbook } from "@pageloop/reader";
import { isFinished, type PracticeSession } from "./practice-session";

export function questionsInSection(questions: QuizQuestion[], startLine: number) {
  return questions.filter((question) => question.sectionStartLine === startLine);
}

export function sectionPage(pages: PracticeSession["pages"], startLine: number) {
  return pages[startLine] ?? 1;
}

export function questionInProgress(
  questions: QuizQuestion[],
  startLine: number,
  pages: PracticeSession["pages"],
) {
  return questionsInSection(questions, startLine)[sectionPage(pages, startLine) - 1];
}

export type SectionLink = { title: string; index: number; startLine: number; firstNumber: number };

// 小节按教材排序，节内按题库排序。连续作答跨节时从该节首题开始。
export function practiceSections(book: Textbook, questions: QuizQuestion[]): SectionLink[] {
  const first = new Map<number, number>();
  for (const { sectionStartLine, number } of questions) {
    if (!first.has(sectionStartLine)) {
      first.set(sectionStartLine, number);
    }
  }
  return book.sections.flatMap(({ title, startLine }, index) => {
    const firstNumber = first.get(startLine);
    return firstNumber === undefined ? [] : [{ title, startLine, index, firstNumber }];
  });
}

// 末题之后按题库原顺序补做。只剩当前题时，先留在本题显示自评结果。
export function nextPracticeStep(
  questions: QuizQuestion[],
  answers: PracticeSession["answers"],
  currentNumber: number,
  nextNumber: number | undefined,
) {
  const pending = questions.find(
    ({ number }) => number !== currentNumber && !isFinished(answers[number]),
  );
  if (nextNumber === undefined) {
    return pending && { number: pending.number, resume: true };
  }
  if (pending || isFinished(answers[currentNumber])) {
    return { number: nextNumber, resume: false };
  }
}
