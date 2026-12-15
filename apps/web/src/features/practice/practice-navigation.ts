import type { QuestionSection, QuizQuestion } from "@pageloop/quiz";
import type { Textbook } from "@pageloop/reader";
import { isFinished, type PracticeSession } from "./practice-session";

export function currentGroup(
  startLine: number,
  independent: PracticeSession["independent"],
): QuestionSection {
  const groupNumber = independent?.activeGroup;
  return groupNumber == null
    ? { sectionStartLine: startLine }
    : { sectionStartLine: null, groupNumber };
}

export function inGroup(question: QuizQuestion, group: QuestionSection) {
  if (group.sectionStartLine !== null) {
    return question.sectionStartLine === group.sectionStartLine;
  }
  return question.sectionStartLine === null && question.groupNumber === group.groupNumber;
}

export function questionsInSection(questions: QuizQuestion[], group: QuestionSection) {
  return questions.filter((question) => inGroup(question, group));
}

export function sectionPage(
  session: Pick<PracticeSession, "pages" | "independent">,
  group: QuestionSection,
) {
  if (group.sectionStartLine === null) {
    return session.independent?.pages[group.groupNumber] ?? 1;
  }
  return session.pages[group.sectionStartLine] ?? 1;
}

export function questionInProgress(
  questions: QuizQuestion[],
  startLine: number,
  pages: PracticeSession["pages"],
  independent?: PracticeSession["independent"],
) {
  const group = currentGroup(startLine, independent);
  const page = sectionPage(independent ? { pages, independent } : { pages }, group);
  return questionsInSection(questions, group)[page - 1];
}

export type SectionLink = { title: string; firstNumber: number } & (
  | { index: number; startLine: number }
  | { index: null; startLine: null }
);

// 小节按教材排序，节内按题库排序。连续作答跨节时从该节首题开始。
export function practiceSections(book: Textbook, questions: QuizQuestion[]): SectionLink[] {
  const first = new Map<number, number>();
  const independent: SectionLink[] = [];
  for (const question of questions) {
    const { sectionStartLine, number } = question;
    if (sectionStartLine === null) {
      if (question.groupNumber === number) {
        independent.push({
          title: question.section,
          startLine: null,
          index: null,
          firstNumber: number,
        });
      }
    } else if (!first.has(sectionStartLine)) {
      first.set(sectionStartLine, number);
    }
  }
  const linked = book.sections.flatMap(({ title, startLine }, index) => {
    const firstNumber = first.get(startLine);
    return firstNumber === undefined ? [] : [{ title, startLine, index, firstNumber }];
  });
  return [...linked, ...independent];
}

// 教材章节后依次列出题库自定义章节。无题的教材页也能前往相邻的练习。
export function adjacentSections(sections: SectionLink[], index: number, group: QuestionSection) {
  if (group.sectionStartLine === null) {
    const current = sections.findIndex((item) => item.firstNumber === group.groupNumber);
    return { previous: sections[current - 1], next: sections[current + 1] };
  }
  return {
    previous: sections.findLast((item) => item.index !== null && item.index < index),
    next: sections.find((item) => item.index === null || item.index > index),
  };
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
