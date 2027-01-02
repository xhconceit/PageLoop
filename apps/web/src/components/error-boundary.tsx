import { Button } from "@pageloop/ui/components/button";
import { cn } from "@pageloop/ui/lib/utils";
import { Component, createRef, type ReactNode } from "react";

type Props = {
  children: ReactNode;
  title: string;
  retryLabel: string;
  inShell?: boolean;
  actions?: ReactNode;
};

// 边界只卸载出错的子树。重试不刷新窗口、不重新启动存储会话，也不展示异常原文。
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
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
    return (
      <main
        className={cn(
          "bg-background text-foreground grid place-content-center-safe gap-4 p-6 text-sm",
          this.props.inShell ? "min-h-full" : "min-h-dvh",
        )}
      >
        <div role="alert" className="max-w-md space-y-2">
          <h1 className="font-display text-xl">{this.props.title}</h1>
          <p className="text-muted-foreground">可以在当前窗口重试。重试不会清空学习记录。</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            ref={this.retry}
            data-error-retry=""
            type="button"
            onClick={() => this.setState({ failed: false })}
          >
            {this.props.retryLabel}
          </Button>
          {this.props.actions}
        </div>
      </main>
    );
  }
}
