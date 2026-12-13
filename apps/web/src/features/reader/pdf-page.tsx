import type { PDFDocumentLoadingTask, PDFDocumentProxy, PdfLayout } from "@pageloop/reader/pdf";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import "./pdf-page.css";

export type PageView = PdfLayout | "pending" | "failed";

// 同一本书翻页时复用文档和 worker，只为当前页生成文字层与画布。
export function usePdfPage(file: Blob | undefined, number: number): PageView | undefined {
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<{ number: number; page: PageView }>();

  useEffect(() => {
    if (!file) {
      return;
    }
    let closed = false;
    let task: PDFDocumentLoadingTask | undefined;
    async function open(source: Blob) {
      const [{ openPdf }, data] = await Promise.all([
        import("@pageloop/reader/pdf"),
        source.arrayBuffer(),
      ]);
      if (closed) {
        return;
      }
      task = openPdf(data);
      const pdf = await task.promise;
      if (!closed) {
        setDocument(pdf);
      }
    }
    open(file).catch(() => {
      if (!closed) {
        setFailed(true);
      }
    });
    return () => {
      closed = true;
      void task?.destroy();
    };
  }, [file]);

  useEffect(() => {
    if (!document) {
      return;
    }
    let closed = false;
    async function load(pdf: PDFDocumentProxy) {
      const [{ pdfPageLayout }, page] = await Promise.all([
        import("@pageloop/reader/pdf"),
        pdf.getPage(number),
      ]);
      const layout = await pdfPageLayout(page);
      if (!closed) {
        setView({ number, page: layout });
      }
    }
    load(document).catch(() => {
      if (!closed) {
        setView({ number, page: "failed" });
      }
    });
    return () => {
      closed = true;
    };
  }, [document, number]);

  if (!file) {
    return undefined;
  }
  if (failed) {
    return "failed";
  }
  return view?.number === number ? view.page : "pending";
}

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
    const viewport = page.getViewport({ scale: density });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    let closed = false;
    const rendering = page.render({ canvas, viewport });
    rendering.promise
      .then(() => {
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
      rendering.cancel();
    };
  }, [page, scale, layout, onError]);

  useEffect(
    () => () => {
      page.cleanup();
    },
    [page],
  );

  return (
    <div className={margin ? "me-(--pdf-note-space)" : "w-full"} ref={stage}>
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
