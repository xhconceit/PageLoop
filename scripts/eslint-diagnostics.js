// @ts-check
/** @typedef {import("eslint").Linter.LintMessage} Message */

export const dependencyRule = "react-hooks/exhaustive-deps";

// 两个规则有时分别指向整个依赖数组和其中一项。统一换算成文件内的字符区间。
/** @param {string} source */
function locate(source) {
  const starts = [0];
  for (const newline of source.matchAll(/\r\n|[\n\r\u2028\u2029]/g)) {
    starts.push(newline.index + newline[0].length);
  }
  /** @param {Message} message */
  return (message) => {
    const start = starts[message.line - 1];
    const end = starts[(message.endLine ?? 0) - 1];
    if (start === undefined || end === undefined || message.endColumn === undefined) {
      return;
    }
    return { start: start + message.column - 1, end: end + message.endColumn - 1 };
  };
}

/**
 * @param {Message} error
 * @param {Message} warning
 * @param {string} source
 * @param {ReturnType<typeof locate>} range
 */
function sameMemoProblem(error, warning, source, range) {
  const a = range(error);
  const b = range(warning);
  if (!a || !b) {
    return false;
  }
  const same = a.start === b.start && a.end === b.end;
  const text = warning.message;
  if (
    error.message.startsWith(
      "Error: Expected the dependency list to be an array of simple expressions",
    )
  ) {
    return (
      same &&
      (/^React Hook (?:React\.)?use(?:Memo|Callback) has a complex expression in the dependency array\./.test(
        text,
      ) ||
        /^The .+ literal is not a valid dependency because it never changes\./.test(text))
    );
  }

  const match = /^React Hook (?:React\.)?(useMemo|useCallback) /.exec(text);
  if (!match) {
    return false;
  }
  const hook = match[1];
  const reason = text.slice(match[0].length);
  if (
    error.message.startsWith(
      `Error: Expected the dependency list for ${hook} to be an array literal`,
    )
  ) {
    if (reason.startsWith("was passed a dependency list that is not an array literal.")) {
      return same;
    }
    return (
      reason.startsWith("has a spread element in its dependency array.") &&
      source[a.start] === "[" &&
      a.start < b.start &&
      b.end < a.end
    );
  }
  if (error.message.startsWith(`Error: Expected a callback function to be passed to ${hook}`)) {
    return a.start === b.start && reason.startsWith("requires an effect callback.");
  }
  return (
    error.message.startsWith(
      "Error: Expected the first argument to be an inline function expression",
    ) &&
    reason.startsWith("received a function whose dependencies are unknown.") &&
    /^\s*\(\s*$/.test(source.slice(b.end, a.start))
  );
}

/** @param {Message} error @param {Message} warning */
function coversEffectWarning(error, warning) {
  const list = error.suggestions?.[0]?.fix.range;
  const target = warning.suggestions?.[0]?.fix.range;
  if (!list || !target || !error.message.startsWith("Error: Found extra effect dependencies")) {
    return false;
  }
  // 仅匹配编译器的标注行，排除代码框里用户写的字符串和注释。
  const annotations = error.message.split("\n").map((line) => /^\s*\|\s+\^+ (.+)$/.exec(line)?.[1]);
  // 事件的修复范围只包含标识符。编译器可能在一个代码框里列出多个不同的事件。
  if (warning.message.startsWith("Functions returned from `useEffectEvent` must not be included")) {
    return (
      list[0] < target[0] &&
      target[1] < list[1] &&
      annotations.includes(warning.message.replace("from the list.", "from the dependencies."))
    );
  }
  // 缺少依赖和多余依赖可能有相同的修复建议。只有同一数组中的每个多余项都已列出才能合并。
  const names =
    /^React Hook \S+ has (?:an unnecessary dependency|unnecessary dependencies): (.+?)\. Either exclude /.exec(
      warning.message,
    )?.[1];
  if (!names || list[0] !== target[0] || list[1] !== target[1]) {
    return false;
  }
  return names
    .split(/, (?:and )?| and /)
    .every(
      (name) =>
        /^'[^']+'$/.test(name) &&
        annotations.includes(`Unnecessary dependency \`${name.slice(1, -1)}\``),
    );
}

/**
 * 仅合并相同文件内能确认属于同一问题的报告。编辑器和终端分别决定如何展示规则名。
 * @param {Message[]} messages
 * @param {string} source
 * @param {(detail: Message, error: Message, warnings: Message[]) => Message} present
 */
export function mergeMessages(messages, source, present) {
  if (messages.length < 2) {
    return messages;
  }
  const unique = [...new Map(messages.map((m) => [JSON.stringify(m), m])).values()];
  const warnings = unique.filter((m) => m.ruleId === dependencyRule && m.severity === 1 && !m.fix);
  if (!warnings.length) {
    return unique;
  }
  const range = locate(source);
  /** @type {Map<Message, {error: Message, warnings: Message[]} | null>} */
  const visible = new Map(unique.map((message) => [message, null]));
  const errors = unique.filter((m) => m.severity === 2 && !m.fix && !m.fatal);
  for (const warning of warnings) {
    const error = errors.find((item) => {
      if (item.ruleId === "react-hooks/use-memo") {
        // 每个 Memo 错误只配对一次，同一数组里的其他展开项仍需各自报告。
        return visible.has(item) && sameMemoProblem(item, warning, source, range);
      }
      return (
        item.ruleId === "react-hooks/exhaustive-effect-dependencies" &&
        coversEffectWarning(item, warning)
      );
    });
    if (error) {
      // Memo 选具体表达式，Effect 保留列出所有多余依赖的完整错误。
      const memo = error.ruleId === "react-hooks/use-memo";
      const detail = memo ? warning : error;
      visible.delete(memo ? error : warning);
      const group = visible.get(detail) ?? { error, warnings: [] };
      group.warnings.push(warning);
      visible.set(detail, group);
    }
  }
  return Array.from(visible, ([detail, group]) =>
    group ? present(detail, group.error, group.warnings) : detail,
  );
}
