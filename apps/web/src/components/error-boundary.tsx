import { Button } from "@pageloop/ui/components/button";
import { cn } from "@pageloop/ui/lib/utils";
import { Component, createRef, type ReactNode } from "react";

type ErrorBoundaryProps = {
  children: ReactNode;
  title: string;
  description: string;
  retryLabel?: string;
  className?: string;
  actions?: ReactNode;
};

// 重试时只重新挂载边界内的内容，保留外层状态。
export class ErrorBoundary extends Component<ErrorBoundaryProps, { failed: boolean }> {
  state = { failed: false };
  private readonly retry = createRef<HTMLButtonElement>();

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.retry.current?.focus();
  }

  render() {
    if (!this.state.failed) {
      return this.props.children;
    }
    const { title, description, retryLabel = "重试页面", className, actions } = this.props;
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
          <Button
            ref={this.retry}
            data-error-retry=""
            type="button"
            onClick={() => this.setState({ failed: false })}
          >
            {retryLabel}
          </Button>
          {actions}
        </div>
      </main>
    );
  }
}
