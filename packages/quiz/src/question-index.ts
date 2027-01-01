import { type QuizQuestion, questionTypeLabel } from "./index";

export type QuestionGroups = ReadonlyMap<number, readonly QuizQuestion[]>;

type QuestionIndex = {
  byLine: QuestionGroups;
  independent: QuestionGroups;
  independentCount: number;
  questionTypes: string;
};

// 题库解析后只读，更换或重新匹配教材会得到新数组。各组只保留原题引用。
const indexes = new WeakMap<readonly QuizQuestion[], QuestionIndex>();

export function questionIndex(questions: readonly QuizQuestion[]): QuestionIndex {
  const existing = indexes.get(questions);
  if (existing) {
    return existing;
  }

  // 教材起始行和独立章节首题号可能相同，分开索引并保留原题顺序。
  const byLine = new Map<number, QuizQuestion[]>();
  const independent = new Map<number, QuizQuestion[]>();
  const types = new Set<string>();
  let independentCount = 0;
  for (const question of questions) {
    const groups = question.sectionStartLine === null ? independent : byLine;
    const key = question.sectionStartLine ?? question.groupNumber;
    const group = groups.get(key);
    if (group) {
      group.push(question);
    } else {
      groups.set(key, [question]);
    }
    if (question.sectionStartLine === null) {
      independentCount++;
    }
    types.add(questionTypeLabel(question));
  }
  const questionTypes = [...types].map((label) => label.replace(/题$/, "")).join(" / ");
  const index = { byLine, independent, independentCount, questionTypes };
  indexes.set(questions, index);
  return index;
}
