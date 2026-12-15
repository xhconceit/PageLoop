import { useCallback, useEffect, useRef } from "react";

// 弹窗校验和资料卡换题库都只接受最后一次选择。文件读取本身可能无法中断。
export function useImportTask(active = true) {
  const task = useRef<AbortController | null>(null);

  const cancel = useCallback(() => {
    task.current?.abort();
    task.current = null;
  }, []);

  // 关闭时弹窗仍会保留表单播放退场动画，读取任务只在打开期间有效。
  useEffect(() => {
    if (active) {
      return cancel;
    }
  }, [active, cancel]);

  function start() {
    cancel();
    task.current = new AbortController();
    return task.current.signal;
  }

  return { start, cancel };
}
