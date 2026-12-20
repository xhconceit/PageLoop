import { useEffect, useState } from "react";

// React.lazy 会记住首次拒绝的 Promise。按挂载发起加载，让重试和再次进入都能重新请求。
export function usePageModule<T>(load: () => Promise<T>) {
  const [result, setResult] = useState<{ module: T } | { failed: true }>();
  useEffect(() => {
    let active = true;
    void load().then(
      (module) => {
        if (active) {
          setResult({ module });
        }
      },
      () => {
        if (active) {
          setResult({ failed: true });
        }
      },
    );
    return () => {
      active = false;
    };
  }, [load]);

  if (result && "failed" in result) {
    throw new Error("页面加载失败");
  }
  return result?.module;
}
