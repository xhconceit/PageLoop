import { Component, createRef, type ReactNode, type RefObject } from "react";

type FallbackProps = {
  retry: () => void;
  retryRef: RefObject<HTMLButtonElement | null>;
};

type ErrorBoundaryProps = {
  children: ReactNode;
  fallback: (props: FallbackProps) => ReactNode;
};

export class ErrorBoundary extends Component<ErrorBoundaryProps, { failed: boolean }> {
  state = { failed: false };
  private readonly retryRef = createRef<HTMLButtonElement>();

  static getDerivedStateFromError() {
    return { failed: true };
  }

  // 只在捕获错误时聚焦，后续保存状态变化不会抢走用户选中的操作。
  componentDidCatch() {
    this.retryRef.current?.focus();
  }

  private readonly retry = () => this.setState({ failed: false });

  render() {
    const { children, fallback } = this.props;
    return this.state.failed ? fallback({ retry: this.retry, retryRef: this.retryRef }) : children;
  }
}
