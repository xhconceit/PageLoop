import type { QuizQuestion } from "@pageloop/quiz";
import { useLayoutEffect, useRef, useState } from "react";
import type { ReviewControls, ReviewPage } from "../practice/mistake-review";
import { isMistake, type PracticeAnswer } from "../practice/practice-session";
import { type LibraryMaterial, type ReadingNote, useReaderStore } from "./reader-store";
import type { ReadingHandle } from "./use-reading-source";

// 先等切题、换节或抽屉关闭后的节点可用。只执行最新一次请求，避免把焦点带回旧位置。
function useReaderFocus() {
  const pending = useRef<number | null>(null);
  useLayoutEffect(
    () => () => {
      if (pending.current !== null) {
        cancelAnimationFrame(pending.current);
      }
    },
    [],
  );

  return (focus: () => void) => {
    if (pending.current !== null) {
      cancelAnimationFrame(pending.current);
    }
    const target = useReaderStore.getState().materials[0];
    pending.current = requestAnimationFrame(() => {
      pending.current = null;
      const current = useReaderStore.getState().materials[0];
      if (
        current &&
        current.id === target?.id &&
        current.selectedSectionIndex === target.selectedSectionIndex &&
        current.quiz === target.quiz &&
        current.practice.pages === target.practice.pages &&
        current.practice.independent === target.practice.independent
      ) {
        focus();
      }
    });
  };
}

type NavigationOptions = {
  quiz: LibraryMaterial["quiz"];
  question: QuizQuestion | undefined;
  initialReview: boolean;
  openPractice: () => boolean;
};

export function useReadingNavigation({
  quiz,
  question,
  initialReview,
  openPractice,
}: NavigationOptions) {
  const [reviewPage, setReviewPage] = useState<ReviewPage>(initialReview ? "list" : null);
  const [source, setSource] = useState<{ number: number; answer: PracticeAnswer } | null>(null);
  const reader = useRef<ReadingHandle>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const visitNote = useReaderStore((state) => state.visitNote);
  const jumpToQuestion = useReaderStore((state) => state.jumpToQuestion);
  const retryAnswer = useReaderStore((state) => state.retryAnswer);
  const focusAfterNavigation = useReaderFocus();
  const reviewing =
    typeof reviewPage === "number"
      ? quiz?.questions.find((item) => item.number === reviewPage)
      : undefined;
  const active = reviewing ?? question;
  const target = active?.sectionStartLine === null ? undefined : active;
  // 翻阅其他小节时保留返回入口。原题开始重答或改评后，上次回看的入口随之失效。
  const pendingReturn = useReaderStore((state) =>
    source && state.materials[0]?.practice.answers[source.number] === source.answer
      ? source.number
      : null,
  );

  function showReview(page: ReviewPage, drawerWillFocus = false) {
    setReviewPage(page);
    setSource(null);
    if (drawerWillFocus) {
      return;
    }
    focusAfterNavigation(() => {
      heading.current?.focus({ preventScroll: true });
    });
  }

  const review: ReviewControls = {
    heading,
    page: reviewPage,
    show: showReview,
    retry(number) {
      jumpToQuestion(number);
      retryAnswer(number);
      const openingDrawer = openPractice();
      showReview(null, openingDrawer);
    },
  };

  function locateSource(note?: ReadingNote | "current") {
    if (note === "current") {
      focusAfterNavigation(() => reader.current?.focus());
      return;
    }
    if (note) {
      visitNote(note);
      focusAfterNavigation(() => reader.current?.locate(note.area ?? note.range));
      return;
    }
    if (target) {
      if (reviewing) {
        jumpToQuestion(target.number);
      }
      const answer = useReaderStore.getState().materials[0]?.practice.answers[target.number];
      setSource(answer && isMistake(answer) ? { number: target.number, answer } : null);
      focusAfterNavigation(() => reader.current?.locateQuestion(target));
    }
  }

  return { reader, review, target, locateSource, pendingReturn };
}
