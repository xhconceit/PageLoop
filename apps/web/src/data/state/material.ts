import type { QuizQuestion } from "@pageloop/quiz";
import type { PracticeSession } from "@pageloop/quiz/practice";
import type { Textbook } from "@pageloop/reader";
import type { PdfArea } from "./pdf-area";
import type { TextMarks, TextRange } from "./text-marks";

export type ImportedQuiz = {
  fileName: string;
  questions: readonly QuizQuestion[];
  source?: string;
};

export type QuizCandidate = ImportedQuiz | { previous: ImportedQuiz | null; next: ImportedQuiz };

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

// 清单只存展示和定位所需的信息，掌握度、草稿、错题等从学习记录计算。
export type CatalogInfo = {
  title: string;
  author: string;
  format: NonNullable<Textbook["format"]>;
  sectionCount: number;
  sectionTitle: string;
  questionCount: number;
  questionTypes: string;
  independentCount: number;
  currentQuestion: number;
};

export type UnopenedMaterial = Omit<LibraryMaterial, "book" | "quiz"> & {
  book: null;
  quiz: { fileName: string; load: () => Promise<string> } | null;
  loadBook: () => Promise<Textbook>;
  info: CatalogInfo;
  preview: (signal: AbortSignal) => Promise<LibraryMaterial>;
  load: () => Promise<LibraryMaterial>;
  loaded: () => LibraryMaterial | undefined;
  release: () => void;
};

export type LibraryItem = LibraryMaterial | UnopenedMaterial;

export type NoteSource = Pick<LibraryMaterial, "notes" | "selectedSectionIndex">;

export type StudyData = {
  // 只记录最近打开顺序。窗口内的阅读目标由路由和 currentMaterialId 决定。
  materials: LibraryItem[];
  // 删除和重启后也不复用编号，避免旧的异步导入结果写入新教材。
  nextMaterialId: number;
  // 只有确认移除的动作才改变此编号，供保存队列区分主动移除和清单缺项。
  lastRemovedId: number | null;
};

export function sameQuestions(current: readonly QuizQuestion[], next: readonly QuizQuestion[]) {
  // 比较解析后的完整题目，包含各题型的选项、答案、填空标签和解析。
  return JSON.stringify(current) === JSON.stringify(next);
}

export function sameQuiz(current: ImportedQuiz | null, next: ImportedQuiz) {
  return current?.fileName === next.fileName && sameQuestions(current.questions, next.questions);
}
