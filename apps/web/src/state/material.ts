import type { QuizQuestion } from "@pageloop/quiz";
import type { PracticeSession } from "@pageloop/quiz/practice";
import type { Textbook } from "@pageloop/reader";
import type { PdfArea } from "./pdf-area";
import type { TextMarks, TextRange } from "./text-marks";

export type ImportedQuiz = {
  fileName: string;
  questions: QuizQuestion[];
  source?: string;
  // 只标记旧库中仍能正常做题、但原文不符合备份契约的题库。不随进度写入。
  sourceIssue?: string;
};

export type ReadingNote = {
  sectionIndex: number;
  content: string;
} & ({ range: TextRange | null; area?: never } | { range: null; area: PdfArea });

export type ReadingPosition = { left: number; top: number };
export const scrollUnits = 1_000_000;

export type LibraryMaterial = {
  id: number;
  materialName: string;
  bookFileName: string;
  book: Textbook;
  quiz: ImportedQuiz | null;
  selectedSectionIndex: number;
  readingPosition?: ReadingPosition | undefined;
  practice: PracticeSession;
  marks: Record<number, TextMarks>;
  notes: ReadingNote[];
};

export type NoteSource = Pick<LibraryMaterial, "notes" | "selectedSectionIndex">;

export type StudyData = {
  // 只记录最近打开顺序。窗口内的阅读目标由路由和 currentMaterialId 决定。
  materials: LibraryMaterial[];
  // 删除和重启后也不复用编号，避免旧的异步导入结果写入新教材。
  nextMaterialId: number;
  // 只有确认移除的动作才改变此编号，供保存队列区分主动移除和清单缺项。
  lastRemovedId: number | null;
};

export function sameQuestions(current: QuizQuestion[], next: QuizQuestion[]) {
  // 比较解析后的完整题目，包含各题型的选项、答案、填空标签和解析。
  return JSON.stringify(current) === JSON.stringify(next);
}

export function quizChange(current: ImportedQuiz | null, next: ImportedQuiz) {
  if (!current || !sameQuestions(current.questions, next.questions)) {
    return "replace";
  }
  if (current.sourceIssue && !next.sourceIssue && next.source) {
    return "repair";
  }
  return current.fileName === next.fileName ? "unchanged" : "replace";
}
