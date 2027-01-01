export { compareChoices, referenceText, submittedText } from "./answer-feedback";
export { answerPromptData } from "./answer-prompt";
export {
  adjacentSections,
  nextPracticeStep,
  openPracticeAt,
  practiceGroup,
  practiceSections,
  questionInProgress,
  resumePracticeTarget,
  type SectionLink,
  sectionPage,
  selectPracticePage,
} from "./practice-navigation";
export {
  type AnswerAction,
  applyPracticeAnswer,
  canSubmit,
  checkBlanks,
  createPracticeSession,
  hasDraft,
  isDraftValue,
  isFinished,
  isMistake,
  isReviewing,
  isValidSubmission,
  lockCorrectBlanks,
  type PracticeAnswer,
  type PracticeSession,
  practiceSummary,
  updateAnswer,
} from "./practice-session";
export { type QuestionGroups, questionIndex } from "./question-index";
