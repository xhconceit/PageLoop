import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import type { PageEffect } from "./use-pdf-display";
import { usePdfNeighbors } from "./use-pdf-neighbors";

type Zoom = number | "fit";
export type PageArrival = { index: number; canvas: HTMLCanvasElement };
export type PageSlide = {
  enter: (scroll: HTMLElement, previous: HTMLCanvasElement) => void;
  expedite: () => number;
  grab: () => number;
  move: (dx: number) => void;
  settle: (step: number, commit: () => void) => void;
  cancel: () => void;
};

function translate(x: number) {
  return `translate3d(${x}px, 0, 0)`;
}

// 和原页使用同样的留白、缩放及居中方式。只在换预览时测量，逐帧只移动整条书页。
function placeCanvas(host: HTMLElement, canvas: HTMLCanvasElement, zoom: Zoom) {
  host.replaceChildren(canvas);
  const style = getComputedStyle(host);
  const left = Number.parseFloat(style.paddingLeft);
  const top = Number.parseFloat(style.paddingTop);
  const width = host.clientWidth - left - Number.parseFloat(style.paddingRight);
  const height = host.clientHeight - top - Number.parseFloat(style.paddingBottom);
  const fitWidth = width / canvas.width;
  const scale = zoom === "fit" ? Math.min(fitWidth, height / canvas.height) : fitWidth * zoom;
  canvas.style.width = `${canvas.width * scale}px`;
  canvas.style.height = `${canvas.height * scale}px`;
  canvas.style.left = `${left + (width - canvas.width * scale) / 2}px`;
  canvas.style.top = `${top + (zoom === "fit" ? (height - canvas.height * scale) / 2 : 0)}px`;
}

function createSlide(
  track: HTMLElement,
  preview: HTMLElement,
  zoom: Zoom,
  effect: Exclude<PageEffect, "none">,
  buttonStep: number,
  neighbor: (step: number) => HTMLCanvasElement | undefined,
  arrive: (step: number, canvas: HTMLCanvasElement) => void,
) {
  let offset = 0;
  let animation: Animation | undefined;
  let turning = 0;
  let moving = track;
  let origin = 0;
  let stopEntry: (() => void) | undefined;

  // 按钮立即更新页码，等新页画好才交接。连按或再滑时结束上一次交接，不排队补翻。
  function enter(scroll: HTMLElement, previous: HTMLCanvasElement) {
    if (!buttonStep || preview.firstChild || offset || animation) {
      return;
    }
    const distance = buttonStep * track.clientWidth;
    buttonStep = 0;
    preview.dataset.side = "outgoing";
    preview.style.transform = "";
    preview.replaceChildren(previous);
    const options = { duration: 160, easing: "ease-out" };
    const incoming = scroll.animate(
      [{ transform: translate(distance) }, { transform: translate(0) }],
      options,
    );
    const outgoing =
      effect === "slide"
        ? preview.animate(
            [{ transform: translate(0) }, { transform: translate(-distance) }],
            options,
          )
        : undefined;
    stopEntry = () => {
      incoming.onfinish = null;
      incoming.cancel();
      outgoing?.cancel();
      preview.replaceChildren();
      stopEntry = undefined;
    };
    incoming.onfinish = stopEntry;
  }

  function reset() {
    stopEntry?.();
    animation?.cancel();
    animation = undefined;
    turning = 0;
    offset = 0;
    origin = 0;
    moving = track;
    track.style.transform = "";
    preview.replaceChildren();
  }

  function mountPreview(step: number) {
    const next = step ? neighbor(step) : undefined;
    // 快速跳页后缓冲层可能还在显示这张图，不能把阅读区内唯一的画布移走。
    const canvas = next?.isConnected && next.parentElement !== preview ? undefined : next;
    if (!canvas && preview.firstChild) {
      preview.replaceChildren();
    }
    if (canvas && preview.firstChild !== canvas) {
      preview.dataset.side = step > 0 ? "next" : "previous";
      preview.style.transform = `translate3d(${step * 100}%, 0, 0)`;
      placeCanvas(preview, canvas, zoom);
    }
    return canvas;
  }

  function show(step: number) {
    stopEntry?.();
    const canvas = mountPreview(step);
    // 平移时整条书页一起移动，覆盖时只移动相邻页。无相邻页时仍给出边界回弹。
    moving = effect === "cover" && canvas ? preview : track;
    origin = moving === preview ? step * track.clientWidth : 0;
    if (moving === preview) {
      track.style.transform = "";
    }
    return canvas;
  }

  // 回弹尚未结束又按住书页时，在屏幕上当前的位置接手，避免先跳回原点。
  function grab() {
    stopEntry?.();
    if (!animation || turning || !preview.firstChild) {
      return 0;
    }
    offset = new DOMMatrixReadOnly(getComputedStyle(moving).transform).m41 - origin;
    animation.cancel();
    animation = undefined;
    moving.style.transform = translate(origin + offset);
    return -offset;
  }

  function move(dx: number) {
    if (turning) {
      return;
    }
    if (animation) {
      reset();
    }
    const direction = Math.sign(dx);
    const distance = show(-direction)
      ? Math.min(Math.abs(dx), track.clientWidth)
      : Math.min(32, Math.abs(dx) * 0.16);
    offset = direction * distance;
    moving.style.transform = translate(origin + offset);
  }

  function glide(target: number, duration: number, done?: () => void) {
    const glideAnimation = moving.animate(
      [{ transform: translate(origin + offset) }, { transform: translate(origin + target) }],
      {
        duration,
        easing: target ? "ease-out" : "ease",
        fill: "forwards",
      },
    );
    animation = glideAnimation;
    glideAnimation.onfinish = () => {
      if (animation === glideAnimation) {
        reset();
        done?.();
      }
    };
  }

  function settle(step: number, commit: () => void) {
    if (turning) {
      return;
    }
    const canvas = show(step);
    if (!canvas) {
      reset();
      commit();
      return;
    }
    turning = step;
    const width = track.clientWidth;
    const duration = Math.max(150, 270 * (1 - Math.abs(offset) / width));
    glide(-step * width, duration, () => {
      arrive(step, canvas);
      commit();
    });
  }

  function cancel() {
    if (!animation && offset) {
      glide(0, Math.min(260, 145 + Math.abs(offset) * 0.3));
    } else if (!animation) {
      reset();
    }
  }

  // 下一次独立横滑已经开始时，让上一页尽快落稳，接续新手势。
  function expedite() {
    if (turning && animation && animation.playbackRate === 1) {
      animation.playbackRate = 2.5;
    }
    return turning;
  }

  return { enter, move, settle, cancel, reset, expedite, grab };
}

const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");

function subscribe(notify: () => void) {
  reducedMotion?.addEventListener("change", notify);
  return () => reducedMotion?.removeEventListener("change", notify);
}

function prefersReducedMotion() {
  return reducedMotion?.matches ?? false;
}

export function usePageSlide(
  source: Blob | undefined,
  index: number,
  total: number,
  zoom: Zoom,
  effect: PageEffect,
) {
  const reduced = useSyncExternalStore(subscribe, prefersReducedMotion);
  const file = reduced || effect === "none" ? undefined : source;
  const viewport = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const motion = useRef<PageSlide | null>(null);
  const arrivalRef = useRef<PageArrival | null>(null);
  const button = useRef<{ target: number; step: number } | null>(null);
  // 放大时仍允许用按钮翻页，但横滑用于平移，不需要预绘相邻页。
  const neighbors = usePdfNeighbors(zoom !== "fit" && zoom > 1 ? undefined : file, index, total);

  function prepareButton(target: number) {
    if (motion.current) {
      button.current = { target, step: target - index };
    }
  }

  useLayoutEffect(() => {
    const pending = button.current;
    button.current = null;
    if (
      !file ||
      effect === "none" ||
      !track.current ||
      !preview.current ||
      !track.current.animate
    ) {
      return;
    }
    const slide = createSlide(
      track.current,
      preview.current,
      zoom,
      effect,
      pending?.target === index ? pending.step : 0,
      (step) => neighbors.current.get(index + step),
      (step, canvas) => {
        arrivalRef.current = { index: index + step, canvas };
      },
    );
    motion.current = slide;
    return () => {
      slide.reset();
      motion.current = null;
    };
  }, [file, index, zoom, effect, neighbors]);

  return { viewport, track, preview, motion, arrivalRef, prepareButton };
}
