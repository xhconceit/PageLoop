import { Button } from "@pageloop/ui/components/button";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ErrorBoundary } from "../components/error-boundary";
import { ErrorPage } from "../components/error-page";
import { paths } from "../config/paths";

export function ExamplesPage() {
  return (
    <ErrorBoundary
      fallback={({ retry, retryRef }) => (
        <ErrorPage
          title="暂时无法显示组件示例"
          description="可以重新加载组件示例，或返回资料库。"
          onRetry={retry}
          retryRef={retryRef}
          actions={
            <Button asChild variant="secondary">
              <Link to={paths.library.getHref()}>返回资料库</Link>
            </Button>
          }
        />
      )}
    >
      <ExamplesContent />
    </ErrorBoundary>
  );
}

function ExamplesContent() {
  const [page, setPage] = useState<typeof import("@pageloop/ui/pages/component-examples") | null>();
  // 每次挂载都发起导入，让错误边界重试时能重新请求失败的脚本。
  useEffect(() => {
    let active = true;
    void import("@pageloop/ui/pages/component-examples")
      .catch(() => null)
      .then((module) => {
        if (active) {
          setPage(module);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (page === null) {
    throw new Error("组件示例加载失败");
  }
  const Examples = page?.default;
  return Examples ? (
    <Examples />
  ) : (
    <p role="status" className="p-6 text-sm">
      正在加载组件示例…
    </p>
  );
}
