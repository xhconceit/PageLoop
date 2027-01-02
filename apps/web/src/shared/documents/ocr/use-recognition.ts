import { useEffect, useRef, useState } from "react";

type RecognitionStatus = "idle" | "working" | "success" | "empty" | "failed" | "cancelled";

// 每个打开的图片或笔记弹窗独占一个识别任务。关闭后迟到的结果不能进入下一份草稿。
export function useRecognition(
  read: (signal: AbortSignal) => Promise<string>,
  onText: (text: string) => void,
) {
  const active = useRef<AbortController | null>(null);
  const [status, setStatus] = useState<RecognitionStatus>("idle");

  useEffect(() => () => active.current?.abort(), []);

  function display(text: string) {
    if (text) {
      onText(text);
    }
    setStatus(text ? "success" : "empty");
  }

  async function recognize() {
    if (active.current) {
      active.current.abort();
      active.current = null;
      setStatus("cancelled");
      return;
    }
    const task = new AbortController();
    active.current = task;
    setStatus("working");
    const { signal } = task;
    try {
      const text = await read(signal);
      if (signal.aborted) {
        return;
      }
      display(text);
    } catch {
      if (!signal.aborted) {
        setStatus("failed");
      }
    } finally {
      if (!signal.aborted) {
        task.abort();
        active.current = null;
      }
    }
  }

  return { working: status === "working", status, recognize };
}
