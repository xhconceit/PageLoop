import { Button } from "@pageloop/ui/components/button";
import { cn } from "@pageloop/ui/lib/utils";
import type { ReactNode, Ref } from "react";

type ErrorPageProps = {
  title: string;
  description?: string;
  onRetry: () => void;
  retryRef: Ref<HTMLButtonElement>;
  retryLabel?: string;
  className?: string;
  actions?: ReactNode;
};

export function ErrorPage({
  title,
  description = "可以在当前窗口重试。重试不会清空学习记录。",
  onRetry,
  retryRef,
  retryLabel = "重试页面",
  className,
  actions,
}: ErrorPageProps) {
  return (
    <main
      className={cn(
        "bg-background text-foreground grid min-h-dvh place-content-center-safe gap-4 p-6 text-sm",
        className,
      )}
    >
      <div role="alert" className="max-w-md space-y-2">
        <h1 className="font-display text-xl">{title}</h1>
        <p className="text-muted-foreground">{description}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button ref={retryRef} data-error-retry="" type="button" onClick={onRetry}>
          {retryLabel}
        </Button>
        {actions}
      </div>
    </main>
  );
}
