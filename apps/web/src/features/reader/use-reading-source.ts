import type { QuizQuestion } from "@pageloop/quiz";
import {
  type Ref,
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { questionSource } from "./question-source";
import { locateSource } from "./reading-source";
import { retainScrollPosition } from "./retain-scroll-position";
import type { TextRange } from "./text-marks";
import type { PageView } from "./use-pdf-page";

export type ReadingHandle = {
  focus: () => void;
  locate: (range?: TextRange | null) => void;
  locateQuestion: (question: QuizQuestion) => void;
};

export function useReadingSource(
  ref: Ref<ReadingHandle>,
  body: string,
  page: PageView | undefined,
) {
  const pdf = page !== undefined;
  const passage = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLElement>(null);
  const pending = useRef<TextRange | null>(null);
  const position = useRef({ top: 0 });
  const [notice, setNotice] = useState<string | null>(null);
  const clearSource = useRef<(() => void) | undefined>(undefined);
  const connectText = useCallback(
    (element: HTMLElement | null) => {
      textRef.current = element;
      const release = retainScrollPosition(element, position.current, pdf ? null : passage.current);
      return () => {
        pending.current = null;
        clearSource.current?.();
        clearSource.current = undefined;
        release?.();
        textRef.current = null;
      };
    },
    [pdf],
  );

  const locate = useCallback((range?: TextRange | null) => {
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
