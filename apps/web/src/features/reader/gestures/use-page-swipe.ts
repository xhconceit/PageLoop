import { type RefObject, useEffectEvent, useLayoutEffect } from "react";
import { usePageSlide } from "../pdf/use-page-slide";
import type { PageEffect, PdfMode } from "../pdf/use-pdf-display";
import { trackPointer } from "./pointer-swipe";
import { trackWheel } from "./wheel-swipe";

type Options = {
  file?: Blob | undefined;
  mode: PdfMode | undefined;
  effect: PageEffect;
  size: string;
  editingNote: boolean;
  index: number;
  total: number;
  selectSection: (index: number) => void;
};

export function usePageSwipe(
  ref: RefObject<HTMLElement | null>,
  { mode, effect, size, editingNote, index, total, selectSection, file }: Options,
) {
  // 放大原页时保留横向平移。
  const zoom = mode === "original" ? Number.parseInt(size, 10) / 100 : "fit";
  const zoomed = zoom !== "fit" && zoom > 1;
  const surface = zoomed || editingNote || total < 2 ? null : (mode ?? "text");
  const { viewport, track, preview, arrivalRef, motion, prepareButton } = usePageSlide(
    editingNote || total < 2 ? undefined : file,
    index,
    total,
    zoom,
    effect,
  );
  // 翻页时保持同一个滚动目标和监听，指针停在原处也能继续翻页。
  const currentPage = useEffectEvent(() => ({
    index,
    total,
    selectSection,
    slide: motion.current,
  }));

  useLayoutEffect(() => {
    const scroll = ref.current;
    if (scroll && surface) {
      return trackWheel(viewport.current ?? scroll, scroll, () => currentPage());
    }
  }, [ref, surface, viewport]);

  useLayoutEffect(() => {
    const scroll = ref.current;
    if (scroll && surface) {
      return trackPointer(viewport.current ?? scroll, scroll, () => currentPage());
    }
  }, [ref, surface, viewport]);

  function onPageChange(page: number) {
    prepareButton(page - 1);
    selectSection(page - 1);
  }

  return { viewport, track, preview, arrivalRef, motion, onPageChange, enabled: surface !== null };
}
