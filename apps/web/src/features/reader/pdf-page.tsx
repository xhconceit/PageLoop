import type { PdfLayout } from "@pageloop/reader/pdf";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";

type PageProps = {
  layout: PdfLayout;
  zoom: number;
  onError: () => void;
  children: ReactNode;
  margin: ((scale: number) => ReactNode) | null;
};

export function PdfPage({ layout, zoom, children, margin, onError }: PageProps) {
  const stage = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const { page } = layout;
  const scale = (width * zoom) / layout.width;

  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) {
      return;
    }
    const measure = () => setWidth(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const host = surface.current;
    if (!host || !scale) {
      return;
    }
    // 保留上一帧直到新图绘制完成，避免分栏伸缩期间闪白。
    const density = Math.min(
      scale * window.devicePixelRatio,
      4096 / Math.max(layout.width, layout.height),
    );
    let closed = false;
    let rendering: ReturnType<typeof page.render> | undefined;
    // 初始化画布时的同步异常和绘制任务的异步失败都要回退到正文。
    async function draw() {
      const viewport = page.getViewport({ scale: density });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      rendering = page.render({ canvas, viewport });
      await rendering.promise;
      return canvas;
    }
    draw()
      .then((canvas) => {
        if (!closed) {
          host.replaceChildren(canvas);
        }
      })
      .catch(() => {
        if (!closed) {
          onError();
        }
      });
    return () => {
      closed = true;
      rendering?.cancel();
    };
  }, [page, scale, layout, onError]);

  useEffect(
    () => () => {
      page.cleanup();
    },
    [page],
  );

  return (
    <div ref={stage} data-pdf-margin={margin ? "" : undefined}>
      <figure
        className="relative mx-auto"
        aria-label={`PDF 原版第 ${page.pageNumber} 页`}
        style={{ width: layout.width * scale, height: layout.height * scale }}
      >
        <div className="size-full overflow-hidden bg-white shadow-sm">
          <div
            className="relative origin-top-left"
            style={{ width: layout.width, height: layout.height, transform: `scale(${scale})` }}
          >
            <div
              ref={surface}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 select-none [&_canvas]:size-full"
            />
            {children}
          </div>
        </div>
        {margin?.(scale)}
      </figure>
    </div>
  );
}
