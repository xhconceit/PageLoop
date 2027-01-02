import { useEffect, useRef, useState } from "react";
import { type Clip, renderClip } from "../shared/documents/pdf/pdf-document";

export function PdfClip({ clip }: { clip: Clip }) {
  const host = useRef<HTMLSpanElement>(null);
  const [error, setError] = useState(false);
  const { file, pageNumber, area } = clip;

  useEffect(() => {
    const node = host.current;
    if (!node) {
      return;
    }
    let disposed = false;
    let preview: AbortController | undefined;
    function clear() {
      preview?.abort();
      preview = undefined;
      node?.replaceChildren();
    }
    // 笔记列表可能横跨数百页。只为视口附近的摘录保留画布。
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (disposed || !entry?.isIntersecting) {
          clear();
          return;
        }
        if (preview) {
          return;
        }
        preview = new AbortController();
        const { signal } = preview;
        renderClip({ file, pageNumber, area }, "preview", signal).then(
          (canvas) => {
            if (!signal.aborted) {
              // 移出视口后保留摘录的占位尺寸，避免上方缩略图卸载时滚动列表跳动。
              node.style.aspectRatio = `${canvas.width} / ${canvas.height}`;
              node.replaceChildren(canvas);
              setError(false);
            }
          },
          () => {
            if (!signal.aborted) {
              setError(true);
            }
          },
        );
      },
      { rootMargin: "120px" },
    );
    observer.observe(node);
    return () => {
      disposed = true;
      observer.disconnect();
      clear();
    };
  }, [file, pageNumber, area]);

  return (
    <>
      <span
        ref={host}
        role="img"
        aria-label={`第 ${pageNumber} 页图片摘录`}
        className="border-control-border bg-practice-surface flex max-h-40 min-h-12 w-full shrink-0 justify-center overflow-hidden rounded-lg border [&_canvas]:max-h-40 [&_canvas]:max-w-full [&_canvas]:object-contain [@media(height<=30rem)]:max-h-20 [@media(height<=30rem)]:[&_canvas]:max-h-20"
      />
      {error ? <span role="status">图片摘录加载失败，请返回原页查看。</span> : null}
    </>
  );
}
