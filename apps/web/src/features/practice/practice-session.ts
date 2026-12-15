import type { FillBlankQuestion, ObjectiveQuestion, QuizQuestion } from "@pageloop/quiz";

// 简答和论述保留原文，选择题保存选项键，填空题按题目顺序保存每一空的原文。
type AnswerValue = string | string[];
type Attempt = { round: number; submitted: AnswerValue; result: "correct" | "incorrect" | null };

export type PracticeAnswer = {
  draft: AnswerValue;
  submitted: AnswerValue | null;
  result: Attempt["result"];
  retrying: boolean;
  history?: Attempt[];
};

export type PracticeSession = {
  // 页码按小节起始行保存，从 1 开始。作答始终使用整份题库的原题号。
  pages: Record<number, number>;
  // 自定义章节按组内第一题的原题号索引。activeGroup 为 null 时练习跟随教材。
  independent?: { activeGroup: number | null; pages: Record<number, number> };
  answers: Record<number, PracticeAnswer>;
};

export function createPracticeSession(
  questions: QuizQuestion[] = [],
  startLine?: number,
): PracticeSession {
  const session: PracticeSession = { pages: {}, answers: {} };
  const first = questions.find((question) => question.sectionStartLine === null);
  if (first) {
    const linked = questions.some((question) => question.sectionStartLine === startLine);
    session.independent = { activeGroup: linked ? null : first.groupNumber, pages: {} };
  }
  return session;
}

export function practiceProgress(session: PracticeSession) {
  const answers = Object.values(session.answers);
  return {
    completed: answers.filter((answer) => answer.submitted !== null).length,
    mastered: answers.filter((answer) => answer.result === "correct").length,
  };
}

export function isFinished(answer: PracticeAnswer | undefined) {
  return answer?.result === "correct" && !answer.retrying;
}

export function isMistake(answer: PracticeAnswer | undefined) {
  return answer?.result === "incorrect";
}

export function isReviewing(
  answer: PracticeAnswer | undefined,
): answer is PracticeAnswer & { submitted: AnswerValue; retrying: false } {
  return answer?.submitted != null && !answer.retrying;
}

// 仅在上轮未全对时锁定已答对的空，整题答对后可从头练习。
export function lockCorrectBlanks(answer: PracticeAnswer | undefined) {
  return Boolean(answer?.retrying && isMistake(answer));
}

export function hasDraft(answer: PracticeAnswer | undefined) {
  if (!answer) {
    return false;
  }
  const { draft, retrying } = answer;
  return (
    retrying || (Array.isArray(draft) ? draft.some((part) => part.trim()) : Boolean(draft.trim()))
  );
}

export function practiceSummary(session: PracticeSession, total: number) {
  const answers = Object.values(session.answers);
  return {
    ...practiceProgress(session),
    mistakes: answers.filter(isMistake).length,
    hasDraft: answers.some(hasDraft),
    finished: total > 0 && answers.length === total && answers.every(isFinished),
  };
}

export type AnswerAction =
  | { type: "edit"; draft: AnswerValue }
  | { type: "submit" }
  | { type: "assess"; result: "correct" | "incorrect" }
  | { type: "retry" }
  | { type: "cancel" };

export function canSubmit(question: QuizQuestion, draft: AnswerValue): boolean {
  if (!("answer" in question)) {
    return typeof draft === "string" && Boolean(draft.trim());
  }
  if (!Array.isArray(draft) || !draft.length) {
    return false;
  }
  if (question.type === "fill_blank") {
    return (
      draft.length === question.answer.length &&
      question.answer.every((_, index) => Boolean(draft[index]?.trim()))
    );
  }
  return (
    (question.type !== "single_choice" || draft.length === 1) &&
    new Set(draft).size === draft.length &&
    draft.every((key) => Object.hasOwn(question.options, key))
  );
}

export function checkBlanks(question: FillBlankQuestion, values: string[]): boolean[] {
  return question.answer.map((accepted, index) => {
    const value = values[index]?.trim();
    return accepted.some((item) => item.trim() === value);
  });
}

function isCorrect(question: ObjectiveQuestion, values: string[]): boolean {
  switch (question.type) {
    case "single_choice":
      return values[0] === question.answer;
    case "multiple_choice": {
      const selected = new Set(values);
      return (
        selected.size === question.answer.length &&
        question.answer.every((key) => selected.has(key))
      );
    }
    case "fill_blank":
      return checkBlanks(question, values).every(Boolean);
  }
}

function grade(question: QuizQuestion, draft: AnswerValue): PracticeAnswer["result"] {
  if (!("answer" in question) || typeof draft === "string") {
    return null;
  }
  return isCorrect(question, draft) ? "correct" : "incorrect";
}

function editDraft(
  question: QuizQuestion,
  previous: PracticeAnswer | undefined,
  draft: AnswerValue,
): PracticeAnswer | undefined {
  const objective = "answer" in question;
  if (objective !== Array.isArray(draft)) {
    return previous;
  }
  if (isReviewing(previous)) {
    return previous;
  }
  const answer = previous ?? { submitted: null, result: null, retrying: false };
  const { submitted } = answer;
  if (
    question.type === "fill_blank" &&
    lockCorrectBlanks(previous) &&
    Array.isArray(submitted) &&
    Array.isArray(draft)
  ) {
    return {
      ...answer,
      draft: checkBlanks(question, submitted).map(
        (correct, index) => (correct ? submitted[index] : draft[index]) ?? "",
      ),
    };
  }
  return { ...answer, draft: draft.slice() };
}

function submit(question: QuizQuestion, answer: PracticeAnswer, empty: AnswerValue) {
  const { draft, submitted } = answer;
  const next: PracticeAnswer = {
    draft: empty,
    submitted: draft,
    result: grade(question, draft),
    retrying: false,
  };
  // 只有再次提交时才归档上一轮。编辑草稿和取消重答都不会产生新记录。
  if (submitted !== null) {
    const history = answer.history ?? [];
    next.history = [...history, { round: history.length + 1, submitted, result: answer.result }];
  }
  return next;
}

export function updateAnswer(
  question: QuizQuestion,
  answer: PracticeAnswer | undefined,
  action: AnswerAction,
): PracticeAnswer | undefined {
  if (action.type === "edit") {
    return editDraft(question, answer, action.draft);
  }
  if (!answer) {
    return answer;
  }
  const objective = "answer" in question;
  const empty = objective ? [] : "";
  const { draft, retrying } = answer;
  const editing = !isReviewing(answer);
  switch (action.type) {
    case "submit": {
      if (!editing || !canSubmit(question, draft)) {
        return answer;
      }
      return submit(question, answer, empty);
    }
    case "assess":
      return editing || objective ? answer : { ...answer, result: action.result };
    case "retry":
      return editing ? answer : { ...answer, draft: answer.submitted.slice(), retrying: true };
    case "cancel":
      return retrying ? { ...answer, draft: empty, retrying: false } : answer;
  }
}
