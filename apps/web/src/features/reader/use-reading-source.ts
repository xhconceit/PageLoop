import type { QuizQuestion } from "@pageloop/quiz";
import {
  type Ref,
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { NoteTarget } from "./pdf-area";
import { questionSource } from "./question-source";
import { locateSource } from "./reading-source";
import { retainScrollPosition } from "./retain-scroll-position";
import type { PageView } from "./use-pdf-page";

export type ReadingHandle = {
  focus: () => void;
  locate: (range?: NoteTarget) => void;
  locateQuestion: (question: QuizQuestion) => void;
};

export function useReadingSource(
  ref: Ref<ReadingHandle>,
  pageKey: string,
  body: string,
  page: PageView | undefined,
) {
  const pdf = page !== undefined;
  const passage = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLElement>(null);
  const pending = useRef<NoteTarget>(null);
  const position = useRef({ pageKey, top: 0 });
  const [notice, setNotice] = useState<string | null>(null);
  const clearSource = useRef<(() => void) | undefined>(undefined);
  const connectText = useCallback(
    (element: HTMLElement | null) => {
      textRef.current = element;
      // 翻页保留滚动容器和焦点，只重置新页的阅读位置和观察器。
      if (element && position.current.pageKey !== pageKey) {
        element.scrollLeft = 0;
        element.scrollTop = 0;
        position.current.pageKey = pageKey;
      }
      const release = retainScrollPosition(element, position.current, pdf ? null : passage.current);
      return () => {
        pending.current = null;
        clearSource.current?.();
        clearSource.current = undefined;
        release?.();
        textRef.current = null;
      };
    },
    [pdf, pageKey],
  );

  const locate = useCallback((range?: NoteTarget) => {
    clearSource.current?.();
    setNotice(null);
    const scroll = textRef.current;
    if (!scroll) {
      return;
    }
    scroll.focus({ preventScroll: true });
    pending.current = passage.current ? null : (range ?? null);
    if (!pending.current) {
      clearSource.current = locateSource(scroll, position.current, passage.current, range);
    }
  }, []);

  // 文字层挂载后只校正摘录位置，不能再次聚焦并打断用户随后开始的输入。
  useLayoutEffect(() => {
    const range = pending.current;
    const scroll = textRef.current;
    if (page !== "pending" && scroll && range) {
      pending.current = null;
      clearSource.current = locateSource(scroll, position.current, passage.current, range);
    }
  }, [page]);

  useImperativeHandle(
    ref,
    () => ({
      focus: () => textRef.current?.focus({ preventScroll: true }),
      locate,
      locateQuestion(target) {
        const source = questionSource(body, target.quote);
        locate(source.range);
        if (source.notice) {
          setNotice(source.notice);
        }
      },
    }),
    [locate, body],
  );

  return { connectText, textRef, passage, notice, locate };
}
