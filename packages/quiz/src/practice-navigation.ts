import type { QuestionSection, QuizQuestion } from "./index";
import {
  currentGroup,
  hasDraft,
  isFinished,
  isMistake,
  type PracticeAnswer,
  type PracticeSession,
  type practiceSummary,
} from "./practice-session";
import { questionIndex } from "./question-index";

function questionsInSection(questions: readonly QuizQuestion[], group: QuestionSection) {
  const { byLine, independent } = questionIndex(questions);
  return group.sectionStartLine === null
    ? (independent.get(group.groupNumber) ?? [])
    : (byLine.get(group.sectionStartLine) ?? []);
}

export function practiceGroup(
  section: { title: string; startLine: number },
  quiz: readonly QuizQuestion[],
  independent: PracticeSession["independent"],
) {
  const group = currentGroup(section.startLine, independent);
  const questions = questionsInSection(quiz, group);
  const title = group.sectionStartLine === null ? questions[0]?.section : section.title;
  return { group, questions, title: title ?? section.title };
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

function setPracticePage(
  practice: PracticeSession,
  group: QuestionSection,
  page: number,
): PracticeSession {
  const { independent } = practice;
  if (group.sectionStartLine === null) {
    if (!independent) {
      return practice;
    }
    return {
      ...practice,
      independent: {
        activeGroup: group.groupNumber,
        pages: { ...independent.pages, [group.groupNumber]: page },
      },
    };
  }
  const pages = { ...practice.pages, [group.sectionStartLine]: page };
  if (independent?.activeGroup != null) {
    return { ...practice, pages, independent: { ...independent, activeGroup: null } };
  }
  return { ...practice, pages };
}

// 分页只查当前组。区分无效页码与主动选择当前页，后者仍是有效操作。
export function selectPracticePage(
  session: PracticeSession,
  questions: readonly QuizQuestion[],
  startLine: number,
  page: number,
) {
  const group = currentGroup(startLine, session.independent);
  if (!questionsInSection(questions, group)[page - 1]) {
    return;
  }
  return {
    changed: sectionPage(session, group) !== page,
    practice: setPracticePage(session, group, page),
  };
}

// 主动跳题使用原题号，进入章节时恢复该组上次的题序。
export function openPracticeAt(
  session: PracticeSession,
  questions: readonly QuizQuestion[],
  number: number,
  destination: "question" | "section",
) {
  const target = questions.find((item) => item.number === number);
  if (!target) {
    return;
  }
  const page =
    destination === "section"
      ? sectionPage(session, target)
      : questionsInSection(questions, target).indexOf(target) + 1;
  return {
    sectionStartLine: target.sectionStartLine,
    practice: setPracticePage(session, target, page),
  };
}

export function questionInProgress(
  questions: readonly QuizQuestion[],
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
export function practiceSections(
  sections: readonly { title: string; startLine: number }[],
  questions: readonly QuizQuestion[],
): SectionLink[] {
  const { byLine, independent } = questionIndex(questions);
  const links: SectionLink[] = sections.flatMap(({ title, startLine }, index) => {
    const firstNumber = byLine.get(startLine)?.[0]?.number;
    return firstNumber === undefined ? [] : [{ title, startLine, index, firstNumber }];
  });
  for (const [firstNumber, group] of independent) {
    const first = group[0];
    if (first) {
      links.push({ title: first.section, startLine: null, index: null, firstNumber });
    }
  }
  return links;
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
  questions: readonly QuizQuestion[],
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

function pendingKind(answer: PracticeAnswer | undefined) {
  if (hasDraft(answer)) {
    return "draft";
  }
  if (isMistake(answer)) {
    return "mistake";
  }
  if (answer?.submitted != null && answer.result === null) {
    return "waiting";
  }
}

function pendingQuestions(total: number, answers: PracticeSession["answers"], current: number) {
  const pending = { draft: 0, mistake: 0, waiting: 0, current, first: 1 };
  // 题号从 1 开始。数字键按题号升序枚举，顺带找出连续掌握后的第一题。
  for (const key of Object.keys(answers)) {
    const n = Number(key);
    if (!Number.isInteger(n) || n < 1 || n > total) {
      continue;
    }
    const answer = answers[n];
    const finished = isFinished(answer);
    if (finished && n === pending.first && n < total) {
      pending.first++;
    }
    if (finished && n === current) {
      pending.current = 0;
    }
    // 同类记录优先当前题，其余保留最小题号。
    const kind = pendingKind(answer);
    if (kind && (!pending[kind] || n === current)) {
      pending[kind] = n;
    }
  }
  return pending;
}

export function resumePracticeTarget(
  total: number,
  answers: PracticeSession["answers"],
  current: number,
  summary: Pick<ReturnType<typeof practiceSummary>, "completed" | "finished">,
): { number: number; intent: "review" | "continue" | "mistake" | "start" } | undefined {
  if (!total) {
    return;
  }
  if (summary.finished) {
    return { number: 1, intent: "review" };
  }

  const pending = pendingQuestions(total, answers, current);
  if (pending.draft) {
    return { number: pending.draft, intent: "continue" };
  }
  if (pending.mistake) {
    return { number: pending.mistake, intent: "mistake" };
  }
  const number = pending.waiting || pending.current || pending.first;
  return {
    number,
    intent: !summary.completed && number === 1 ? "start" : "continue",
  };
}
