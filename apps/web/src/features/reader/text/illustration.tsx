import type { BookImage, illustrationLoader } from "@pageloop/reader";
import { Button } from "@pageloop/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@pageloop/ui/components/dialog";
import { Icon } from "@pageloop/ui/components/icon";
import { cn } from "@pageloop/ui/lib/utils";
import { useEffect, useRef, useState } from "react";
import { IllustrationText } from "./illustration-text";

type PictureProps = {
  image: BookImage;
  load: ReturnType<typeof illustrationLoader>;
  label: string;
};

function EnlargedPicture({ url, label, open }: { url: string; label: string; open: boolean }) {
  const image = useRef<HTMLImageElement>(null);
  const [zoom, setZoom] = useState(100);
  const [ratio, setRatio] = useState(1);
  return (
    <>
      <div className="flex items-center gap-3">
        <DialogTitle className="min-w-0 flex-1 truncate">{label}</DialogTitle>
        <DialogClose asChild>
          <Button type="button" variant="tool" shape="circle" aria-label="关闭大图">
            <Icon name="x" />
          </Button>
        </DialogClose>
      </div>
      <div className="@container-size flex min-h-0 flex-1 overflow-auto overscroll-contain">
        <img
          ref={image}
          src={url}
          alt={label}
          className="bg-primary-foreground m-auto h-auto max-w-none shrink-0"
          onLoad={({ currentTarget }) =>
            setRatio(currentTarget.naturalWidth / currentTarget.naturalHeight)
          }
          style={{ width: `min(${zoom}cqw, ${ratio * zoom}cqh)` }}
        />
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button
          type="button"
          variant="tool"
          disabled={zoom <= 100}
          onClick={() => setZoom(zoom - 50)}
        >
          缩小
        </Button>
        <Button
          type="button"
          variant="link"
          title="适应窗口"
          aria-label={`适应窗口，当前 ${zoom}%`}
          onClick={() => setZoom(100)}
        >
          {zoom}%
        </Button>
        <Button
          type="button"
          variant="tool"
          disabled={zoom >= 400}
          onClick={() => setZoom(zoom + 50)}
        >
          放大
        </Button>
      </div>
      {open ? <IllustrationText image={image} /> : null}
    </>
  );
}

export function Illustration({ image, load, label }: PictureProps) {
  const host = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState<string | null>();
  useEffect(() => {
    const element = host.current;
    if (!element) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    let address: string | undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting) || signal.aborted) {
          return;
        }
        observer.disconnect();
        load(image, signal)
          .then((blob) => {
            if (!signal.aborted) {
              address = URL.createObjectURL(blob);
              setUrl(address);
            }
          })
          .catch(() => {
            if (!signal.aborted) {
              setUrl(null);
            }
          });
      },
      { rootMargin: "400px" },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      controller.abort();
      if (address) {
        URL.revokeObjectURL(address);
      }
    };
  }, [image, load]);

  // 正文区域不插入任何提示文字节点，错误说明和图片名称都交给替代文字。
  return (
    <span
      ref={host}
      className={cn(
        "max-w-full align-middle select-none",
        image.inline ? "inline-block" : "my-3 block text-center",
      )}
    >
      {url ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button
              type="button"
              variant="link"
              className="hover:ring-brand-accent h-auto max-w-full cursor-zoom-in border-0 p-0 align-middle hover:ring-2"
              aria-label={`查看大图 · ${label}`}
              title="查看大图"
            >
              <img
                src={url}
                alt={label}
                draggable={false}
                className="bg-primary-foreground min-w-0 rounded-sm"
                onError={() => setUrl(null)}
              />
            </Button>
          </DialogTrigger>
          <DialogContent className="h-full max-w-6xl gap-3 p-3 sm:p-4" aria-describedby={undefined}>
            <EnlargedPicture url={url} label={label} open={open} />
          </DialogContent>
        </Dialog>
      ) : (
        <img
          className={cn(
            "text-muted-foreground inline-block max-w-full rounded-sm text-sm",
            url === undefined && "bg-practice-surface motion-safe:animate-pulse",
            image.inline ? "min-h-6 min-w-6" : "min-h-32 w-full",
          )}
          alt={url === null ? `无法显示插图 · ${label}` : `正在加载 · ${label}`}
        />
      )}
    </span>
  );
}
