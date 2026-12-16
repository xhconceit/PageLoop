import type { PdfLayout } from "@pageloop/reader/pdf";
import { cn } from "@pageloop/ui/lib/utils";
import { type ReactNode, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";

import { PreviousPage } from "./pdf-page-buffer";

type PageProps = {
  layout: PdfLayout;
  zoom: number | "fit";
  night?: boolean;
  onError: () => void;
  children: ReactNode;
  overlay?: ReactNode;
  margin: ((scale: number) => ReactNode) | null;
};

export function PdfPage({ layout, zoom, night, children, overlay, margin, onError }: PageProps) {
  const stage = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  const { page } = layout;
  const keep = useContext(PreviousPage);

  // 在旧页从 DOM 移除前交接画布，连续翻页时跳过尚未画好的中间页。
  useLayoutEffect(() => {
    const host = surface.current;
    return () => {
      const canvas = host?.firstElementChild;
      if (canvas instanceof HTMLCanvasElement) {
        keep?.(canvas);
      }
    };
  }, [keep]);

  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) {
      return;
    }
    // 整页时容器已扣除阅读区留白和页边笔记宽度。画布、文字层和摘录共用同一比例。
    const measure = () => {
      const widthScale = element.clientWidth / layout.width;
      setScale(
        zoom === "fit"
          ? Math.min(widthScale, element.clientHeight / layout.height)
          : widthScale * zoom,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [layout.width, layout.height, zoom]);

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
        if (!closed && surface.current === host) {
          host.replaceChildren(canvas);
          keep?.(null);
        }
      })
      .catch(() => {
        if (!closed && surface.current === host) {
          host.replaceChildren();
          keep?.(null);
          onError();
        }
      });
    return () => {
      closed = true;
      rendering?.cancel();
    };
  }, [page, scale, layout, onError, keep]);

  useEffect(
    () => () => {
      page.cleanup();
    },
    [page],
  );

  return (
    <div
      ref={stage}
      data-pdf-margin={margin ? "" : undefined}
      className={zoom === "fit" ? "grid h-full grid-cols-1 grid-rows-1 items-center" : undefined}
    >
      <figure
        className="relative mx-auto"
        aria-label={`PDF 原版第 ${page.pageNumber} 页`}
        style={{ width: layout.width * scale, height: layout.height * scale }}
      >
        <div className={cn("size-full overflow-hidden shadow-sm", !night && "bg-white")}>
          <div
            className="relative origin-top-left"
            style={{ width: layout.width, height: layout.height, transform: `scale(${scale})` }}
          >
            <div
              ref={surface}
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute inset-0 select-none [&_canvas]:size-full",
                night && "contrast-85 hue-rotate-180 invert",
              )}
            />
            {children}
          </div>
        </div>
        {overlay}
        {margin?.(scale)}
      </figure>
    </div>
  );
}
