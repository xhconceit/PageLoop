/**
 * 中文 IME 五重联合防误触守卫
 * 联合校验：compositionstart/end 态、!isComposing、key !== 'Process'、keyCode !== 229、compositionend 后 90ms 冷却窗口
 * 返回组词状态的读取函数，供即时搜索等交互共用。提交冷却不影响上屏后的筛选。
 */
export function attachImeEnterGuard(element, onSubmit, options = {}) {
  const { allowShiftNewline = false, signal } = options;
  let composing = false;
  let lastCompositionEnd = -Infinity;

  element.addEventListener(
    "compositionstart",
    () => {
      composing = true;
    },
    { signal },
  );

  element.addEventListener(
    "compositionend",
    () => {
      composing = false;
      lastCompositionEnd = performance.now();
    },
    { signal },
  );

  element.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Enter") {
        return;
      }
      if (allowShiftNewline && event.shiftKey) {
        return;
      }
      const withinCooldown = performance.now() - lastCompositionEnd < 90;
      if (
        composing ||
        event.isComposing ||
        event.key === "Process" ||
        event.keyCode === 229 ||
        withinCooldown
      ) {
        event.preventDefault();
        return;
      }
      event.preventDefault();
      onSubmit(event);
    },
    { signal },
  );
  return () => composing;
}
